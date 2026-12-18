"""Authoritative Song-Ming HD-2D costume blueprints and faceless head specs
for all 81 Hiep Khach Hanh NPCs, Crowds, Mobs, Elites, Beasts, and Bosses.

Every human/humanoid actor is redesigned with:
1. Curated 4-tone Song-Ming material ramps harmonized with hero_mortal_auth.
2. Zone-aware material remapping (head/torso/legs) with front/back consistency
   so zero raw Wandering Sword outfits or palettes remain.
3. Explicit per-actor crown_protect_rows & max_face_h guards so hair crowns,
   silver hair, scholar caps, helmets, and headbands are NEVER eaten into skin.
4. Structural garment sculpting: full-shoulder bare-chest martial gi dressing,
   head-anchored hair topknot, warrior mane sculpting, back emblem cleanup,
   2px Shaolin kasaya drapes, Hanfu cross-collars, official round-collars,
   artisan aprons, armor gorgets, sashes, patchwork, and contrasting hem trims.
5. Spotless zero-eye faceless head modes across all clips and directions.
"""

from __future__ import annotations

from typing import Any

# =============================================================================
# 1. Curated Song-Ming HD-2D 4-Tone Material Ramps [HI, MID, SHD, DEEP]
#    Harmonized with hero_mortal_auth warm natural lighting and warm-ink sel-out.
# =============================================================================
RAMPS: dict[str, tuple[tuple[int, int, int], ...]] = {
    # Neutral linens, ivories, hemps, and weathered robes
    "WARM_HEMP": ((236, 218, 182), (194, 168, 134), (144, 118, 88), (98, 76, 54)),
    "OATMEAL_LINEN": ((228, 212, 186), (186, 168, 142), (138, 122, 98), (94, 80, 62)),
    "MOON_IVORY": ((240, 234, 218), (202, 196, 180), (152, 146, 134), (104, 100, 90)),
    "CLOUD_MIST": ((198, 206, 208), (154, 164, 168), (108, 118, 124), (70, 78, 84)),
    "ASH_LINEN": ((182, 176, 164), (140, 134, 124), (98, 94, 86), (64, 60, 54)),

    # Earth, leather, bark, walnut, and weathered wood tones
    "TEA_BROWN": ((186, 148, 108), (146, 110, 74), (104, 74, 48), (68, 46, 28)),
    "WALNUT_BARK": ((150, 112, 82), (112, 80, 56), (78, 54, 38), (50, 34, 24)),
    "SMOKED_LEATHER": ((132, 98, 76), (96, 68, 52), (66, 46, 36), (44, 30, 24)),
    "SADDLE_TAN": ((200, 152, 100), (160, 114, 68), (114, 78, 44), (76, 50, 28)),
    "CHESTNUT_HIDE": ((166, 104, 68), (128, 76, 46), (88, 50, 30), (58, 32, 20)),
    "REED_STRAW": ((222, 196, 122), (182, 154, 84), (132, 108, 54), (86, 68, 32)),

    # Monastic saffron, ochre, cinnabar, terracotta, and burnt amber
    "AGED_SAFFRON": ((224, 176, 84), (188, 136, 52), (138, 94, 34), (92, 60, 22)),
    "CLAY_OCHRE": ((208, 154, 92), (168, 116, 64), (122, 80, 42), (82, 52, 26)),
    "BURNT_AMBER": ((196, 128, 66), (154, 94, 44), (108, 62, 28), (72, 40, 18)),
    "CINNABAR_MONK": ((196, 80, 58), (154, 52, 38), (110, 34, 24), (72, 22, 16)),
    "TERRACOTTA": ((196, 104, 76), (156, 74, 52), (112, 48, 34), (74, 32, 22)),
    "CRIMSON_SONG": ((182, 64, 60), (140, 42, 42), (96, 26, 28), (62, 16, 18)),
    "RUSSET_CAPTAIN": ((168, 78, 64), (128, 54, 44), (88, 34, 28), (58, 22, 18)),

    # Greens, mosses, celadons, and jade scholar tones
    "EMERALD_JADE": ((114, 174, 142), (74, 132, 104), (46, 92, 70), (28, 60, 46)),
    "CELADON_JADE": ((154, 192, 168), (112, 152, 130), (76, 110, 92), (48, 74, 60)),
    "MIST_CELADON": ((178, 202, 188), (136, 164, 150), (94, 120, 108), (62, 82, 74)),
    "SAGE_OLIVE": ((152, 164, 114), (112, 124, 80), (76, 86, 52), (48, 56, 34)),
    "DEEP_MOSS": ((120, 132, 76), (84, 94, 50), (54, 62, 32), (34, 40, 20)),
    "PINE_SLATE": ((94, 124, 114), (64, 92, 84), (42, 64, 58), (26, 42, 38)),
    "VENOM_JADE": ((102, 162, 128), (64, 118, 88), (40, 80, 58), (24, 52, 38)),

    # Indigos, river blues, ink slates, and midnight tones
    "PINE_INDIGO": ((92, 120, 144), (62, 86, 108), (40, 58, 76), (26, 38, 52)),
    "RIVER_INDIGO": ((104, 136, 164), (70, 100, 126), (46, 68, 90), (30, 46, 62)),
    "INDIGO_MARTIAL": ((90, 110, 136), (60, 76, 100), (40, 52, 70), (26, 34, 46)),
    "ASH_BLUE": ((134, 152, 168), (96, 112, 128), (66, 78, 92), (42, 50, 62)),
    "MIDNIGHT_INDIGO": ((74, 82, 114), (50, 56, 84), (32, 36, 58), (20, 22, 38)),
    "INK_SLATE": ((106, 104, 112), (76, 74, 82), (50, 48, 56), (32, 30, 36)),
    "CHARCOAL_PANT": ((110, 98, 92), (80, 70, 66), (54, 46, 44), (34, 28, 27)),
    "OBSIDIAN_INK": ((82, 76, 80), (56, 52, 56), (36, 32, 36), (22, 20, 22)),

    # Plums, wines, peach-blossoms, and rich merchant silks
    "PLUM_WINE": ((154, 86, 114), (116, 58, 82), (80, 36, 54), (52, 22, 36)),
    "BURGUNDY_SILK": ((164, 74, 82), (124, 48, 56), (86, 30, 36), (56, 18, 22)),
    "WINE_BERRY": ((182, 102, 114), (142, 70, 82), (100, 44, 54), (66, 28, 36)),
    "PEACH_SILK": ((236, 186, 174), (204, 146, 134), (158, 104, 94), (110, 68, 62)),
    "TERRACOTTA_PEACH": ((212, 138, 114), (174, 102, 82), (128, 70, 54), (86, 44, 34)),

    # Metals, bronzes, antique gold, and hammered silver
    "ANTIQUE_GOLD": ((232, 200, 120), (192, 156, 76), (140, 108, 46), (92, 68, 26)),
    "BRONZE_ARMOR": ((180, 150, 104), (138, 110, 70), (96, 74, 44), (62, 46, 26)),
    "IRON_STEEL": ((174, 180, 186), (128, 134, 142), (86, 92, 100), (54, 58, 66)),
    "ANTIQUE_SILVER": ((210, 212, 216), (164, 168, 176), (116, 122, 132), (74, 80, 90)),

    # Natural hair & elder silver beard ramps
    "HAIR_INK": ((80, 52, 34), (40, 26, 19), (22, 14, 11), (14, 9, 8)),
    "HAIR_CHESTNUT": ((116, 74, 48), (78, 46, 30), (50, 28, 18), (30, 16, 10)),
    "HAIR_SILVER": ((236, 232, 222), (194, 190, 180), (142, 138, 130), (94, 90, 84)),
    "HAIR_GREY": ((184, 180, 174), (138, 134, 130), (94, 90, 88), (62, 58, 56)),
}

# Skin tones harmonized with hero_mortal_auth (HI, MID, SHD, OUT_SKIN)
SKIN_TONES: dict[str, tuple[tuple[int, int, int], ...]] = {
    "hero_warm": ((248, 210, 162), (228, 174, 120), (182, 120, 76), (96, 54, 30)),
    "fair_jade": ((250, 218, 178), (232, 184, 138), (188, 132, 92), (104, 62, 38)),
    "sun_bronze": ((236, 190, 138), (208, 152, 100), (162, 104, 62), (88, 48, 26)),
    "elder_warm": ((244, 204, 158), (220, 168, 118), (174, 116, 74), (94, 52, 30)),
}

# =============================================================================
# 2. Canonical 81-Actor Roster (100% parity with Hiep Khach Hanh world catalog)
# =============================================================================
CURATED_ACTORS: list[dict[str, Any]] = [
    # --- A. NPCs & SECT/TOWN CROWD (42) ---
    {"sheet_id": "npc_thieu_lam_phuong_truong_bb022", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "Phuong Truong Huyen Tu (Thieu Lam)", "pak_actor": "ShaoLingShi/FangZhang", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thieu_lam_thu_toa_bb021", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "Thu Toa Huyen Kho / Huyen Tich", "pak_actor": "ShaoLingShi/ShaoLingShi_D1", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thieu_lam_la_han_bd060", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "La Han Duong Kho Tue", "pak_actor": "ShaoLingShi/ZuiSeng", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thieu_lam_tao_dia_bb019", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "Tao Dia Tang (Tang Kinh Cac)", "pak_actor": "ShaoLingShi/SaoDiSeng", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thieu_lam_su_gia_bb027", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "Su Gia Thieu Lam (Tiep Dan)", "pak_actor": "ShaoLingShi/ShaoLingShi_A1", "faceless": True, "combat_capable": True},
    {"sheet_id": "crowd_thieu_lam_de_tu", "category": "npc", "subcat": "sect_thieu_lam", "vi_name": "De Tu Thieu Lam (Luyen Vo / Ho Kinh)", "pak_actor": "ShaoLingShi/ShaoLinSi_D2", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_vo_dang_chan_nhan_bb046", "category": "npc", "subcat": "sect_vo_dang", "vi_name": "Truong Tam Phong Chan Nhan", "pak_actor": "WuDangPai/ZhangSanFeng", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_vo_dang_chuong_mon_bc031", "category": "npc", "subcat": "sect_vo_dang", "vi_name": "Vo Dang Chuong Mon", "pak_actor": "WuDangPai/QingXu", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_vo_dang_dai_hiep_bb033", "category": "npc", "subcat": "sect_vo_dang", "vi_name": "Vo Dang Dai Hiep", "pak_actor": "WuDangPai/MoWen", "faceless": True, "combat_capable": True},
    {"sheet_id": "crowd_vo_dang_de_tu", "category": "npc", "subcat": "sect_vo_dang", "vi_name": "De Tu Vo Dang (Luyen Thai Cuc)", "pak_actor": "WuDangPai/DaoTong", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_cai_bang_bang_chu_ba014", "category": "npc", "subcat": "sect_cai_bang", "vi_name": "Kieu Bang Chu (Cai Bang)", "pak_actor": "GaiBang/LiYuanXing", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_cai_bang_lao_tien_boi_ba016", "category": "npc", "subcat": "sect_cai_bang", "vi_name": "Hong Lao Tien Boi (Cai Bang)", "pak_actor": "GaiBang/ZuoJiangLong", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_cai_bang_truong_lao_ba015", "category": "npc", "subcat": "sect_cai_bang", "vi_name": "Truong Lao Cai Bang", "pak_actor": "GaiBang/WuTianLiu", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_cai_bang_de_tu_bd035", "category": "npc", "subcat": "sect_cai_bang", "vi_name": "De Tu / Tham Tu Cai Bang", "pak_actor": "GaiBang/GaiBang_B2", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_dao_hoa_dao_chu_bc030", "category": "npc", "subcat": "sect_dao_hoa", "vi_name": "Dao Chu Hoang Duoc Su", "pak_actor": "MingJianShanZhuang/OuYangHeng", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_dao_hoa_co_nuong_ea002", "category": "npc", "subcat": "sect_dao_hoa", "vi_name": "Hoang Co Nuong (Dao Hoa Dao)", "pak_actor": "MingJianShanZhuang/OuYangXue", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_dao_hoa_su_huynh_bd073", "category": "npc", "subcat": "sect_dao_hoa", "vi_name": "Su Huynh Dao Hoa Dao", "pak_actor": "MingJianShanZhuang/MingJianShanZhuang_B1", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_ngu_doc_giao_chu_da009", "category": "npc", "subcat": "sect_ngu_doc", "vi_name": "Giao Chu Lam Phuong Hoang", "pak_actor": "WuDuJiao/LanKongQue", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_ngu_doc_thieu_chu_dc001", "category": "npc", "subcat": "sect_ngu_doc", "vi_name": "Thieu Giao Chu Ha Thiet Thu", "pak_actor": "WuDuJiao/ChiLongNv", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_ngu_doc_truong_lao_bc028", "category": "npc", "subcat": "sect_ngu_doc", "vi_name": "Truong Lao Ngu Doc", "pak_actor": "WuDuJiao/WuPuoPuo", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_truong_thon_bb018", "category": "npc", "subcat": "town_official", "vi_name": "Truong Thon Thanh Phong", "pak_actor": "TongYong/OldMan", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_phu_doan_bb054", "category": "npc", "subcat": "town_official", "vi_name": "Phu Doan Lac Duong", "pak_actor": "LiuShanMen/TongAn", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_tuong_quan_bd070", "category": "npc", "subcat": "town_official", "vi_name": "Tuong Quan Tran Thu", "pak_actor": "TongYong/JiangJun", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_vo_su_bb008", "category": "npc", "subcat": "town_official", "vi_name": "Vo Su Thanh Phong", "pak_actor": "TongYong/WuShi", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_loi_dai_quan_bb058", "category": "npc", "subcat": "town_official", "vi_name": "Quan Loi Dai Dot Pha", "pak_actor": "LiuShanMen/LiuXiong", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thuong_hoi_bb056", "category": "npc", "subcat": "town_service", "vi_name": "Chu Tiem Thuong Hoi", "pak_actor": "TongYong/FuShang_1", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_tap_hoa_bb001", "category": "npc", "subcat": "town_service", "vi_name": "Chu Tiem Tap Hoa", "pak_actor": "TongYong/ShangRen_1", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_tieu_nhi_bc022", "category": "npc", "subcat": "town_service", "vi_name": "Tieu Nhi Quan Tra", "pak_actor": "TongYong/XiaoEr", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_cho_den_bd104", "category": "npc", "subcat": "town_service", "vi_name": "Chu Tiem Cho Den Hac Thuy", "pak_actor": "TongYong/HeiYiRen_6", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_thien_co_ba005", "category": "npc", "subcat": "town_service", "vi_name": "Thien Co Lao Nhan", "pak_actor": "TongYong/LaoDao", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_trinh_sat_bd058", "category": "npc", "subcat": "town_service", "vi_name": "Trinh Sat Tieu Cuc", "pak_actor": "LiuShanMen/LiuShanMen_B1", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_nghe_kim_tho_ren_bc002", "category": "npc", "subcat": "profession", "vi_name": "Lao Tho Ren", "pak_actor": "TongYong/TieJiang_1", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_nghe_moc_lao_nong_bd076", "category": "npc", "subcat": "profession", "vi_name": "Lao Nong / An Si Hai Thuoc", "pak_actor": "TongYong/QiaoFu_1", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_nghe_thuy_dai_phu_bb003", "category": "npc", "subcat": "profession", "vi_name": "Dai Phu / Duoc Su", "pak_actor": "TongYong/LangZhong_2", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_nghe_hoa_tuu_quan_ec001", "category": "npc", "subcat": "profession", "vi_name": "Chuong Quy Tuu Quan", "pak_actor": "TongYong/MinNv_2", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_nghe_tho_tieu_dau_bb039", "category": "npc", "subcat": "profession", "vi_name": "Tong Tieu Dau", "pak_actor": "TongYong/BiaoShi_2", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_ma_phu", "category": "npc", "subcat": "town_crowd", "vi_name": "Ma Phu (Chu Chuong Ngua)", "pak_actor": "TongYong/BaoBiao", "faceless": True, "combat_capable": True},
    {"sheet_id": "npc_ngu_phu", "category": "npc", "subcat": "town_crowd", "vi_name": "Ngu Phu / Cheo Do", "pak_actor": "TongYong/CaoMaoRen_2", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_dan_lang_nam", "category": "npc", "subcat": "town_crowd", "vi_name": "Dan Lang Nam", "pak_actor": "TongYong/MinFu_1", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_dan_lang_nu", "category": "npc", "subcat": "town_crowd", "vi_name": "Dan Lang Nu", "pak_actor": "TongYong/MinNv_1", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_thu_sinh", "category": "npc", "subcat": "town_crowd", "vi_name": "Thu Sinh Lac Duong", "pak_actor": "TongYong/ShuSheng", "faceless": True, "combat_capable": False},
    {"sheet_id": "npc_linh_canh", "category": "npc", "subcat": "town_crowd", "vi_name": "Linh Canh Thanh Tran", "pak_actor": "TongYong/GuanBing_2", "faceless": True, "combat_capable": True},

    # --- B. MOBS, ELITES, TRIALS & BEASTS (25) ---
    {"sheet_id": "mob_moc_nhan_za001", "category": "mob", "subcat": "construct_trial", "vi_name": "Moc Nhan Thu Chieu", "pak_actor": "TongYong/CaoMaoRen_3", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_dong_nhan_la_han", "category": "mob", "subcat": "construct_trial", "vi_name": "Dong Nhan La Han", "pak_actor": "ShaoLingShi/ShaoLinSi_C2", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_vo_dang_that_tiet", "category": "mob", "subcat": "construct_trial", "vi_name": "That Tiet Kiem Khach", "pak_actor": "WuDangPai/WuDangPai_A1", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_son_tac_bc003", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Son Tac Luc Lam", "pak_actor": "TongYong/TuFei_3", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_dao_khach_giang_ho", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Dao Khach Luc Lam", "pak_actor": "TongYong/TuFei_8", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_thuong_khach_quan_dao", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Thuong Khach Quan Dao", "pak_actor": "TianLongBang/TianLongBang_A2", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_vo_tac_son_lam", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Vo Tac Son Lam", "pak_actor": "ERenGu/ERenGu_A3", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_cung_thu_luc_lam", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Cung Thu Luc Lam", "pak_actor": "ZhanQi/NingGuoGongBing", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_am_khi_thu_giang_ho", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Am Khi Thu Hac Dao", "pak_actor": "TongYong/HeiYiRen_5", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_doc_su_mieu_cuong", "category": "mob", "subcat": "bandit_cultist", "vi_name": "Doc Su Mieu Cuong", "pak_actor": "WuDuJiao/WuDuJiao_A1", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_tinh_anh_thiet_huyet", "category": "mob", "subcat": "elite", "vi_name": "Tinh Anh Thiet Huyet", "pak_actor": "TongYong/HaiDao_4", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_tinh_anh_tat_phong", "category": "mob", "subcat": "elite", "vi_name": "Tinh Anh Tat Phong", "pak_actor": "ShenYinMen/LengYue_1", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_tinh_anh_doc_vu", "category": "mob", "subcat": "elite", "vi_name": "Tinh Anh Doc Vu", "pak_actor": "WuDuJiao/WuGongShi", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_ta_giao_do", "category": "mob", "subcat": "elite", "vi_name": "Ta Giao Do", "pak_actor": "XuanHuoJiao/XuanHuoJiao_A1", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_co_lo_ho_ve", "category": "mob", "subcat": "elite", "vi_name": "Co Lo Ho Ve", "pak_actor": "ZhanQi/YuanGuoFuBing", "faceless": True, "combat_capable": True},
    {"sheet_id": "mob_da_lang", "category": "mob", "subcat": "beast", "vi_name": "Da Lang", "pak_actor": "DongWu/Lang_2", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_da_tru", "category": "mob", "subcat": "beast", "vi_name": "Da Tru", "pak_actor": "DongWu/YeZhu_1", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_hac_hung", "category": "mob", "subcat": "beast", "vi_name": "Hac Hung", "pak_actor": "DongWu/Xiong_1", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_manh_ho", "category": "mob", "subcat": "beast", "vi_name": "Manh Ho", "pak_actor": "DongWu/LaoHu", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_hac_bao", "category": "mob", "subcat": "beast", "vi_name": "Hac Bao", "pak_actor": "DongWu/BaoZi_1", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_doc_xa", "category": "mob", "subcat": "beast", "vi_name": "Xich Doc Xa", "pak_actor": "DongWu/DuShe_7", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_da_vien", "category": "mob", "subcat": "beast", "vi_name": "Da Vien", "pak_actor": "DongWu/YuanHou", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_doc_hiet", "category": "mob", "subcat": "beast", "vi_name": "Doc Hiet", "pak_actor": "DongWu/Xiezi_1", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_doc_thu", "category": "mob", "subcat": "beast", "vi_name": "Doc Thu", "pak_actor": "DongWu/ZhiZhu_3", "faceless": False, "combat_capable": True},
    {"sheet_id": "mob_kim_thiem", "category": "mob", "subcat": "beast", "vi_name": "Doc Thiem", "pak_actor": "DongWu/ChanChu_1", "faceless": False, "combat_capable": True},

    # --- C. BOSSES (14) ---
    {"sheet_id": "boss_tam_ma_tong_su", "category": "boss", "subcat": "world_boss", "vi_name": "Tam Ma Tong Su", "pak_actor": "ERenGu/WuMing", "faceless": False, "combat_capable": True},
    {"sheet_id": "boss_gold_metal", "category": "boss", "subcat": "golden_boss", "vi_name": "Kim Mao Su Vuong", "pak_actor": "TongYong/FaJinMie", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_gold_wood", "category": "boss", "subcat": "golden_boss", "vi_name": "Doc Long Mieu Cuong", "pak_actor": "WuDuJiao/SheJiSi", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_gold_water", "category": "boss", "subcat": "golden_boss", "vi_name": "Bich Ba Giao Chu", "pak_actor": "ChangShengDian/GuSiGui", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_gold_fire", "category": "boss", "subcat": "golden_boss", "vi_name": "Xich Diem Phap Vuong", "pak_actor": "TongYong/LaMa", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_gold_earth", "category": "boss", "subcat": "golden_boss", "vi_name": "Son Nhac Kim Cang", "pak_actor": "TongYong/DaChui_2", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_ho_kinh_kim_cang", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Ho Kinh Kim Cang", "pak_actor": "TongYong/YaTouTuo", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_huyet_cot_ma_quan", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Huyet Cot Ma Quan", "pak_actor": "ERenGu/MoWenXie", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_xich_thiet_lo_chu", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Xich Thiet Lo Chu", "pak_actor": "XuanHuoJiao/KuLao", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_van_doc_duoc_vuong", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Van Doc Duoc Vuong", "pak_actor": "WuDuJiao/ZhiZhuShi", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_tu_bao_trang_chu", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Tu Bao Dai Trang Chu", "pak_actor": "ShenYinMen/YinWuJin", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_vo_lam_loi_chu", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Vo Lam Minh Loi Chu", "pak_actor": "TianLongBang/CaoYuTian", "faceless": True, "combat_capable": True},
    {"sheet_id": "boss_tu_tuong_co_ton", "category": "boss", "subcat": "dungeon_boss", "vi_name": "Tu Tuong Co Ton", "pak_actor": "TongYong/TianMoJiaMo", "faceless": False, "combat_capable": True},
    {"sheet_id": "boss_cu_mang_yeu_vuong", "category": "boss", "subcat": "beast_boss", "vi_name": "Cu Mang Yeu Vuong", "pak_actor": "DongWu/JuMang", "faceless": False, "combat_capable": True},
]

# =============================================================================
# 3. Per-Actor Original Song-Ming Costume & Faceless Head Blueprints
#
# Key anatomical fields:
#   face_mode:
#     "clean"            -> spotless 3-tone faceless oval, zero eyes/brows/mouth/beard
#     "bald_monk"        -> 3D sculpted shaved bald skull dome + faceless oval
#     "elder_beard_bald" -> 3D bald dome + spotless face + clean silver chin beard only
#     "elder_beard"      -> hair/hat + spotless face (0 eyebrows!) + silver chin beard only
#     "hood_shadow"      -> smooth dark shadowed faceless void under hood/straw hat
#     "bandana_mask"     -> spotless faceless upper eye-strip above lower cloth mask
#   crown_protect_rows: minimum pixel rows from head_top strictly protected as hair/hat/helmet
#   max_face_h: maximum height of painted face oval (prevents tall conehead bleed)
#   tall_headpiece: True for towering crowns/helmets (>10px above forehead)
# =============================================================================

COSTUME_BLUEPRINTS: dict[str, dict[str, Any]] = {
    # =========================================================================
    # SECT 1: THIEU LAM (6 NPCs -- Song-Ming Cinnabar / Hemp / Ochre / Walnut)
    # =========================================================================
    "npc_thieu_lam_phuong_truong_bb022": {
        "face_mode": "elder_beard_bald", "skin_tone": "elder_warm",
        "head_map": {"white_light": "HAIR_SILVER", "cyan_teal": "HAIR_SILVER", "grey_mid": "HAIR_SILVER"},
        "torso_map": {"orange_brown": "OATMEAL_LINEN", "amber_gold": "WARM_HEMP", "yellow_gold": "ANTIQUE_GOLD", "red": "CINNABAR_MONK"},
        "legs_map": {"orange_brown": "WARM_HEMP", "amber_gold": "OATMEAL_LINEN", "red": "CINNABAR_MONK", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("kasaya", "CINNABAR_MONK"), "sash": ("monk_cord", "WALNUT_BARK"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {"beads_chest": True},
    },
    "npc_thieu_lam_thu_toa_bb021": {
        "face_mode": "bald_monk", "skin_tone": "hero_warm",
        "head_map": {},
        "torso_map": {"red": "BURNT_AMBER", "orange_brown": "AGED_SAFFRON", "amber_gold": "WARM_HEMP", "yellow_gold": "ANTIQUE_GOLD"},
        "legs_map": {"red": "WALNUT_BARK", "orange_brown": "BURNT_AMBER", "grey_mid": "OATMEAL_LINEN", "white_light": "OATMEAL_LINEN", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("kasaya", "CINNABAR_MONK"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": "WARM_HEMP", "extras": {"beads_chest": True},
    },
    "npc_thieu_lam_la_han_bd060": {
        "face_mode": "bald_monk", "skin_tone": "sun_bronze",
        "head_map": {},
        "torso_map": {"blue": "WALNUT_BARK", "orange_brown": "CLAY_OCHRE", "amber_gold": "AGED_SAFFRON", "grey_mid": "WARM_HEMP", "charcoal": "SMOKED_LEATHER"},
        "legs_map": {"blue": "CHARCOAL_PANT", "orange_brown": "TEA_BROWN", "amber_gold": "AGED_SAFFRON", "grey_mid": "WARM_HEMP", "white_light": "OATMEAL_LINEN"},
        "collar": ("kasaya", "AGED_SAFFRON"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {"protect_side_wood": True},
    },
    "npc_thieu_lam_tao_dia_bb019": {
        "face_mode": "elder_beard", "skin_tone": "elder_warm", "crown_protect_rows": 4, "max_face_h": 5,
        "head_map": {"white_light": "HAIR_SILVER", "grey_mid": "HAIR_SILVER", "cyan_teal": "HAIR_SILVER", "charcoal": "HAIR_GREY"},
        "torso_map": {"blue": "ASH_LINEN", "grey_mid": "OATMEAL_LINEN", "cyan_teal": "SAGE_OLIVE", "charcoal": "WALNUT_BARK"},
        "legs_map": {"blue": "WALNUT_BARK", "grey_mid": "ASH_LINEN", "cyan_teal": "WALNUT_BARK", "charcoal": "SMOKED_LEATHER"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("monk_cord", "WALNUT_BARK"),
        "hem_trim": "WARM_HEMP", "extras": {"protect_side_wood": True},
    },
    "npc_thieu_lam_su_gia_bb027": {
        "face_mode": "bald_monk", "skin_tone": "hero_warm",
        "head_map": {"blue": "CLAY_OCHRE"},
        "torso_map": {"cyan_teal": "CLAY_OCHRE", "blue": "BURNT_AMBER", "white_light": "WARM_HEMP", "grey_mid": "OATMEAL_LINEN"},
        "legs_map": {"grey_mid": "CHARCOAL_PANT", "cyan_teal": "WALNUT_BARK", "blue": "WALNUT_BARK", "white_light": "WARM_HEMP", "orange_brown": "TEA_BROWN"},
        "collar": ("kasaya", "CINNABAR_MONK"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": None, "extras": {},
    },
    "crowd_thieu_lam_de_tu": {
        "face_mode": "bald_monk", "skin_tone": "hero_warm",
        "head_map": {},
        "torso_map": {"orange_brown": "OATMEAL_LINEN", "amber_gold": "WARM_HEMP", "grey_mid": "ASH_LINEN", "charcoal": "WALNUT_BARK"},
        "legs_map": {"orange_brown": "WALNUT_BARK", "cyan_teal": "CHARCOAL_PANT", "grey_mid": "CHARCOAL_PANT", "white_light": "WARM_HEMP"},
        "collar": ("kasaya", "CLAY_OCHRE"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": "WARM_HEMP", "extras": {},
    },

    # =========================================================================
    # SECT 2: VO DANG (4 NPCs -- Song-Ming Celadon Jade / Moon Ivory / Pine Slate)
    # =========================================================================
    "npc_vo_dang_chan_nhan_bb046": {
        "face_mode": "elder_beard", "skin_tone": "elder_warm", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"white_light": "HAIR_SILVER", "grey_mid": "HAIR_SILVER", "charcoal": "BRONZE_ARMOR"},
        "torso_map": {"white_light": "MIST_CELADON", "grey_mid": "CELADON_JADE", "charcoal": "PINE_SLATE", "orange_brown": "BRONZE_ARMOR"},
        "legs_map": {"white_light": "MIST_CELADON", "grey_mid": "CELADON_JADE", "charcoal": "PINE_SLATE"},
        "collar": ("hanfu_v", "PINE_SLATE"), "sash": ("broad_sash", "PINE_SLATE"),
        "hem_trim": "PINE_SLATE", "extras": {"strip_back_emblem": "MIST_CELADON"},
    },
    "npc_vo_dang_chuong_mon_bc031": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 8, "max_face_h": 5,
        "head_map": {"grey_mid": "HAIR_GREY", "charcoal": "HAIR_INK", "white_light": "ANTIQUE_GOLD", "blue": "CELADON_JADE", "yellow_gold": "ANTIQUE_GOLD", "orange_brown": "BRONZE_ARMOR"},
        "torso_map": {"charcoal": "PINE_SLATE", "cyan_teal": "MIST_CELADON", "blue": "EMERALD_JADE", "white_light": "MOON_IVORY", "grey_mid": "MIST_CELADON"},
        "legs_map": {"charcoal": "PINE_SLATE", "cyan_teal": "MIST_CELADON", "blue": "PINE_SLATE", "white_light": "MOON_IVORY", "orange_brown": "ANTIQUE_GOLD"},
        "collar": ("hanfu_v", "ANTIQUE_GOLD"), "sash": ("jade_belt", "CELADON_JADE"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {"strip_back_emblem": "PINE_SLATE"},
    },
    "npc_vo_dang_dai_hiep_bb033": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "blue": "CELADON_JADE", "grey_mid": "ANTIQUE_SILVER"},
        "torso_map": {"blue": "CELADON_JADE", "cyan_teal": "MIST_CELADON", "white_light": "OATMEAL_LINEN", "charcoal": "PINE_SLATE"},
        "legs_map": {"blue": "PINE_SLATE", "white_light": "OATMEAL_LINEN", "cyan_teal": "CELADON_JADE", "charcoal": "OBSIDIAN_INK", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "PINE_SLATE"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": "PINE_SLATE", "extras": {"strip_back_emblem": "CELADON_JADE"},
    },
    "crowd_vo_dang_de_tu": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "white_light": "MOON_IVORY", "amber_gold": "BRONZE_ARMOR", "grey_mid": "HAIR_INK"},
        "torso_map": {"blue": "CELADON_JADE", "cyan_teal": "MIST_CELADON", "white_light": "OATMEAL_LINEN", "red": "PINE_SLATE", "grey_mid": "MIST_CELADON"},
        "legs_map": {"blue": "PINE_SLATE", "red": "PINE_SLATE", "grey_mid": "MIST_CELADON", "white_light": "OATMEAL_LINEN", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("broad_sash", "PINE_SLATE"),
        "hem_trim": "MOON_IVORY", "extras": {"strip_back_emblem": "CELADON_JADE"},
    },

    # =========================================================================
    # SECT 3: CAI BANG (4 NPCs -- Weathered Bark / Moss / Terracotta Patchwork)
    # =========================================================================
    "npc_cai_bang_bang_chu_ba014": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "grey_mid": "HAIR_CHESTNUT", "purple": "TERRACOTTA"},
        "torso_map": {"charcoal": "SMOKED_LEATHER", "purple": "TEA_BROWN", "grey_mid": "WARM_HEMP", "orange_brown": "CHESTNUT_HIDE"},
        "legs_map": {"grey_mid": "SMOKED_LEATHER", "charcoal": "CHARCOAL_PANT", "purple": "WALNUT_BARK", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": "WARM_HEMP", "extras": {"sculpt_hat_to_mane": True, "protect_side_metal": True},
    },
    "npc_cai_bang_lao_tien_boi_ba016": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_GREY", "grey_mid": "HAIR_SILVER", "amber_gold": "BRONZE_ARMOR"},
        "torso_map": {"orange_brown": "TEA_BROWN", "blue": "DEEP_MOSS", "charcoal": "WALNUT_BARK"},
        "legs_map": {"orange_brown": "WALNUT_BARK", "blue": "CHARCOAL_PANT", "grey_mid": "WARM_HEMP", "cyan_teal": "DEEP_MOSS"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("patch_belt", "CLAY_OCHRE"),
        "hem_trim": None, "extras": {"protect_buckets": {"green_jade"}, "patchwork": "DEEP_MOSS"},
    },
    "npc_cai_bang_truong_lao_ba015": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "red": "TERRACOTTA", "grey_mid": "HAIR_GREY"},
        "torso_map": {"orange_brown": "SAGE_OLIVE", "grey_mid": "WARM_HEMP", "white_light": "OATMEAL_LINEN", "red": "TERRACOTTA", "charcoal": "DEEP_MOSS"},
        "legs_map": {"orange_brown": "WALNUT_BARK", "charcoal": "CHARCOAL_PANT", "red": "TERRACOTTA", "grey_mid": "SAGE_OLIVE"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("patch_belt", "TERRACOTTA"),
        "hem_trim": None, "extras": {"patchwork": "WARM_HEMP", "protect_side_wood": True},
    },
    "npc_cai_bang_de_tu_bd035": {
        "face_mode": "clean", "skin_tone": "hero_warm", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 7,
        "head_map": {"grey_mid": "HAIR_CHESTNUT", "charcoal": "HAIR_INK", "red": "TERRACOTTA", "white_light": "HAIR_CHESTNUT"},
        "torso_map": {"red": "CLAY_OCHRE", "blue": "DEEP_MOSS", "orange_brown": "TEA_BROWN", "amber_gold": "WARM_HEMP"},
        "legs_map": {"orange_brown": "WALNUT_BARK", "blue": "CHARCOAL_PANT", "amber_gold": "WARM_HEMP", "white_light": "WARM_HEMP"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("patch_belt", "TERRACOTTA"),
        "hem_trim": None, "extras": {"patchwork": "DEEP_MOSS"},
    },

    # =========================================================================
    # SECT 4: DAO HOA DAO (3 NPCs -- Emerald Thanh Bao & Peach-Blossom Silk)
    # =========================================================================
    "npc_dao_hoa_dao_chu_bc030": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "amber_gold": "CELADON_JADE", "yellow_gold": "ANTIQUE_GOLD", "orange_brown": "BRONZE_ARMOR"},
        "torso_map": {"cyan_teal": "EMERALD_JADE", "blue": "EMERALD_JADE", "yellow_gold": "MOON_IVORY", "orange_brown": "PINE_SLATE", "amber_gold": "CELADON_JADE"},
        "legs_map": {"cyan_teal": "EMERALD_JADE", "blue": "PINE_SLATE", "orange_brown": "PINE_SLATE", "grey_mid": "MOON_IVORY", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("jade_belt", "INK_SLATE"),
        "hem_trim": "PEACH_SILK", "extras": {},
    },
    "npc_dao_hoa_co_nuong_ea002": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 5, "max_face_h": 5,
        # Jade + antique-gold hair ribbons (NEVER flesh-toned peach next to face!)
        "head_map": {"purple": "HAIR_INK", "cyan_teal": "CELADON_JADE", "blue": "ANTIQUE_GOLD", "white_light": "CELADON_JADE"},
        "torso_map": {"cyan_teal": "MOON_IVORY", "blue": "PEACH_SILK", "red": "CELADON_JADE", "purple": "PEACH_SILK"},
        "legs_map": {"cyan_teal": "PEACH_SILK", "white_light": "MOON_IVORY", "grey_mid": "CELADON_JADE", "green_jade": "CELADON_JADE"},
        "collar": ("hanfu_v", "CELADON_JADE"), "sash": ("broad_sash", "CELADON_JADE"),
        "hem_trim": "CELADON_JADE", "extras": {},
    },
    "npc_dao_hoa_su_huynh_bd073": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "amber_gold": "CELADON_JADE", "orange_brown": "BRONZE_ARMOR", "grey_mid": "HAIR_INK"},
        "torso_map": {"yellow_gold": "CELADON_JADE", "amber_gold": "CELADON_JADE", "orange_brown": "PINE_SLATE", "charcoal": "MOON_IVORY", "green_jade": "EMERALD_JADE"},
        "legs_map": {"yellow_gold": "CELADON_JADE", "amber_gold": "PINE_SLATE", "orange_brown": "PINE_SLATE", "charcoal": "INK_SLATE", "green_jade": "EMERALD_JADE"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("broad_sash", "PEACH_SILK"),
        "hem_trim": "MOON_IVORY", "extras": {},
    },

    # =========================================================================
    # SECT 5: NGU DOC GIAO (3 NPCs -- Midnight Indigo, Oxidized Silver & Plum Wine)
    # =========================================================================
    "npc_ngu_doc_giao_chu_da009": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 10, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"blue": "ANTIQUE_SILVER", "cyan_teal": "IRON_STEEL", "white_light": "ANTIQUE_SILVER", "purple": "HAIR_INK"},
        "torso_map": {"blue": "MIDNIGHT_INDIGO", "cyan_teal": "VENOM_JADE", "yellow_gold": "ANTIQUE_SILVER", "red": "PLUM_WINE", "pink_magenta": "PLUM_WINE"},
        "legs_map": {"red": "PLUM_WINE", "blue": "MIDNIGHT_INDIGO", "green_jade": "VENOM_JADE", "cyan_teal": "VENOM_JADE"},
        "collar": ("miao_v", "ANTIQUE_SILVER"), "sash": ("jade_belt", "ANTIQUE_SILVER"),
        "hem_trim": "VENOM_JADE", "extras": {},
    },
    "npc_ngu_doc_thieu_chu_dc001": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 7, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"cyan_teal": "ANTIQUE_SILVER", "purple": "HAIR_INK", "white_light": "ANTIQUE_SILVER", "green_jade": "VENOM_JADE"},
        "torso_map": {"purple": "MIDNIGHT_INDIGO", "green_jade": "VENOM_JADE", "cyan_teal": "ANTIQUE_SILVER", "pink_magenta": "PLUM_WINE"},
        "legs_map": {"pink_magenta": "PLUM_WINE", "blue": "MIDNIGHT_INDIGO", "purple": "OBSIDIAN_INK", "cyan_teal": "ANTIQUE_SILVER"},
        "collar": ("miao_v", "ANTIQUE_SILVER"), "sash": ("broad_sash", "PLUM_WINE"),
        "hem_trim": "VENOM_JADE", "extras": {},
    },
    "npc_ngu_doc_truong_lao_bc028": {
        "face_mode": "clean", "skin_tone": "elder_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"blue": "PLUM_WINE", "grey_mid": "ANTIQUE_SILVER", "charcoal": "OBSIDIAN_INK"},
        "torso_map": {"blue": "PLUM_WINE", "red": "VENOM_JADE", "yellow_gold": "ANTIQUE_GOLD", "orange_brown": "SMOKED_LEATHER"},
        "legs_map": {"blue": "OBSIDIAN_INK", "green_jade": "VENOM_JADE", "red": "PLUM_WINE", "orange_brown": "WALNUT_BARK", "charcoal": "OBSIDIAN_INK"},
        "collar": ("miao_v", "ANTIQUE_GOLD"), "sash": ("broad_sash", "VENOM_JADE"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {"protect_side_wood": True},
    },

    # =========================================================================
    # TOWN OFFICIALS, GENERALS & MARTIAL MASTERS (5 NPCs)
    # =========================================================================
    "npc_truong_thon_bb018": {
        "face_mode": "elder_beard", "skin_tone": "elder_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"white_light": "HAIR_SILVER", "yellow_gold": "HAIR_SILVER", "amber_gold": "HAIR_SILVER", "orange_brown": "HAIR_SILVER"},
        # Unified sage-olive + warm-hemp robe across BOTH front and back!
        "torso_map": {"orange_brown": "SAGE_OLIVE", "amber_gold": "WARM_HEMP", "white_light": "OATMEAL_LINEN", "yellow_gold": "OATMEAL_LINEN"},
        "legs_map": {"orange_brown": "DEEP_MOSS", "cyan_teal": "CHARCOAL_PANT", "red": "WALNUT_BARK"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": "WARM_HEMP", "extras": {"protect_side_wood": True, "torso_tan_to": "SAGE_OLIVE"},
    },
    "npc_phu_doan_bb054": {
        "face_mode": "clean", "skin_tone": "elder_warm", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"charcoal": "OBSIDIAN_INK", "grey_mid": "INK_SLATE", "white_light": "ANTIQUE_GOLD"},
        "torso_map": {"blue": "CRIMSON_SONG", "orange_brown": "ANTIQUE_GOLD", "white_light": "MOON_IVORY", "grey_mid": "OATMEAL_LINEN", "charcoal": "OBSIDIAN_INK"},
        "legs_map": {"blue": "CRIMSON_SONG", "orange_brown": "ANTIQUE_GOLD", "white_light": "MOON_IVORY", "yellow_gold": "ANTIQUE_GOLD", "charcoal": "OBSIDIAN_INK"},
        "collar": ("official_round", "MOON_IVORY"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "npc_tuong_quan_bd070": {
        # Redesigned Song-Ming Obsidian-Iron + Bronze General Armor (distinct from raw WS red+yellow!)
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"charcoal": "IRON_STEEL", "red": "BURGUNDY_SILK", "amber_gold": "BRONZE_ARMOR", "grey_mid": "IRON_STEEL"},
        "torso_map": {"red": "OBSIDIAN_INK", "blue": "IRON_STEEL", "yellow_gold": "BRONZE_ARMOR", "pink_magenta": "BURGUNDY_SILK", "amber_gold": "BRONZE_ARMOR"},
        "legs_map": {"red": "OBSIDIAN_INK", "green_jade": "INK_SLATE", "pink_magenta": "BURGUNDY_SILK", "orange_brown": "BRONZE_ARMOR", "blue": "IRON_STEEL"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("jade_belt", "CRIMSON_SONG"),
        "hem_trim": "BRONZE_ARMOR", "extras": {},
    },
    "npc_vo_su_bb008": {
        # FULL STRUCTURAL TRANSFORMATION: shirtless WS bald wrestler -> Song-Ming Martial Master in Tailored Indigo Gi + Hair Topknot!
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 3, "max_face_h": 5,
        "head_map": {"red": "INDIGO_MARTIAL", "charcoal": "HAIR_INK", "white_light": "WARM_HEMP"},
        "torso_map": {"red": "INDIGO_MARTIAL", "blue": "CHARCOAL_PANT"},
        "legs_map": {"blue": "CHARCOAL_PANT", "charcoal": "OBSIDIAN_INK", "grey_mid": "WARM_HEMP", "red": "TERRACOTTA"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": "OATMEAL_LINEN",
        "extras": {"dress_bare_chest": "INDIGO_MARTIAL", "sculpt_hair_topknot": "HAIR_INK"},
    },
    "npc_loi_dai_quan_bb058": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 8, "max_face_h": 5,
        "head_map": {"grey_mid": "HAIR_INK", "charcoal": "HAIR_INK", "amber_gold": "BRONZE_ARMOR", "orange_brown": "BRONZE_ARMOR", "red": "TERRACOTTA", "yellow_gold": "ANTIQUE_GOLD"},
        "torso_map": {"red": "RUSSET_CAPTAIN", "charcoal": "PINE_INDIGO", "grey_mid": "OATMEAL_LINEN", "amber_gold": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD"},
        "legs_map": {"charcoal": "MIDNIGHT_INDIGO", "red": "RUSSET_CAPTAIN", "grey_mid": "WARM_HEMP", "amber_gold": "ANTIQUE_GOLD", "orange_brown": "BRONZE_ARMOR"},
        "collar": ("hanfu_v", "ANTIQUE_GOLD"), "sash": ("jade_belt", "OATMEAL_LINEN"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {"strip_back_emblem": "PINE_INDIGO"},
    },

    # =========================================================================
    # MERCHANTS, TEA HOUSE & JIANGHU SERVICES (6 NPCs)
    # =========================================================================
    "npc_thuong_hoi_bb056": {
        "face_mode": "clean", "skin_tone": "elder_warm", "crown_protect_rows": 6, "max_face_h": 6,
        "head_map": {"grey_mid": "INK_SLATE", "white_light": "INK_SLATE", "red": "PLUM_WINE", "charcoal": "HAIR_INK", "orange_brown": "INK_SLATE", "warm_skin_tan": "INK_SLATE"},
        "torso_map": {"red": "BURGUNDY_SILK", "cyan_teal": "OATMEAL_LINEN", "orange_brown": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD"},
        "legs_map": {"red": "OBSIDIAN_INK", "charcoal": "OBSIDIAN_INK", "orange_brown": "BURGUNDY_SILK", "amber_gold": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("official_round", "OATMEAL_LINEN"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {"torso_tan_to": "BURGUNDY_SILK", "head_tan_to": "INK_SLATE"},
    },
    "npc_tap_hoa_bb001": {
        # Redesigned River-Indigo & Warm-Hemp Merchant Coat + Dark Scholar Cap (distinct from raw WS olive/brown!)
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 10, "max_face_h": 6, "tall_headpiece": True,
        "head_map": {"orange_brown": "INK_SLATE", "blue": "PINE_INDIGO", "amber_gold": "BRONZE_ARMOR", "yellow_gold": "ANTIQUE_GOLD", "charcoal": "OBSIDIAN_INK", "white_light": "ASH_BLUE"},
        "torso_map": {"orange_brown": "RIVER_INDIGO", "blue": "PINE_INDIGO", "charcoal": "PINE_INDIGO", "grey_mid": "OATMEAL_LINEN"},
        "legs_map": {"blue": "CHARCOAL_PANT", "orange_brown": "PINE_INDIGO", "grey_mid": "CHARCOAL_PANT", "cyan_teal": "PINE_INDIGO"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {"torso_tan_to": "RIVER_INDIGO", "legs_tan_to": "CHARCOAL_PANT", "head_tan_to": "INK_SLATE", "apron_ramp": "OATMEAL_LINEN"},
    },
    "npc_tieu_nhi_bc022": {
        # High-contrast dark ink-slate waiter cap + oatmeal linen + sage-olive vest (ZERO flesh-colored conehead!)
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"grey_mid": "INK_SLATE", "white_light": "PINE_INDIGO", "charcoal": "OBSIDIAN_INK", "red": "TERRACOTTA"},
        "torso_map": {"grey_mid": "SAGE_OLIVE", "white_light": "OATMEAL_LINEN", "cyan_teal": "DEEP_MOSS", "blue": "SAGE_OLIVE"},
        "legs_map": {"charcoal": "CHARCOAL_PANT", "grey_mid": "WALNUT_BARK", "white_light": "OATMEAL_LINEN"},
        "collar": ("apron_bib", "OATMEAL_LINEN"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {"apron_ramp": "OATMEAL_LINEN"},
    },
    "npc_cho_den_bd104": {
        "face_mode": "hood_shadow", "skin_tone": "hero_warm", "crown_protect_rows": 5,
        "head_map": {"grey_mid": "OBSIDIAN_INK", "charcoal": "OBSIDIAN_INK", "cyan_teal": "PLUM_WINE", "red": "PLUM_WINE"},
        "torso_map": {"grey_mid": "OBSIDIAN_INK", "charcoal": "MIDNIGHT_INDIGO", "cyan_teal": "PLUM_WINE", "red": "PLUM_WINE", "orange_brown": "BRONZE_ARMOR"},
        "legs_map": {"charcoal": "OBSIDIAN_INK", "grey_mid": "MIDNIGHT_INDIGO", "red": "PLUM_WINE", "cyan_teal": "OBSIDIAN_INK"},
        "collar": ("hanfu_v", "BRONZE_ARMOR"), "sash": ("broad_sash", "PLUM_WINE"),
        "hem_trim": "BRONZE_ARMOR", "extras": {},
    },
    "npc_thien_co_ba005": {
        # Clean faceless (original WS LaoDao has a small mustache+open mouth, not a hanging beard!)
        "face_mode": "clean", "skin_tone": "elder_warm", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"charcoal": "PLUM_WINE", "white_light": "ANTIQUE_GOLD", "grey_mid": "INK_SLATE", "amber_gold": "ANTIQUE_GOLD"},
        "torso_map": {"blue": "PLUM_WINE", "white_light": "MOON_IVORY", "purple": "MIDNIGHT_INDIGO", "cyan_teal": "ASH_BLUE", "red": "ANTIQUE_GOLD"},
        "legs_map": {"blue": "MIDNIGHT_INDIGO", "grey_mid": "CLOUD_MIST", "orange_brown": "BRONZE_ARMOR"},
        "collar": ("hanfu_v", "ANTIQUE_GOLD"), "sash": ("jade_belt", "MOON_IVORY"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "npc_trinh_sat_bd058": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"charcoal": "WALNUT_BARK", "grey_mid": "TEA_BROWN", "orange_brown": "TEA_BROWN", "pink_magenta": "TERRACOTTA"},
        "torso_map": {"grey_mid": "DEEP_MOSS", "red": "CHESTNUT_HIDE", "cyan_teal": "SAGE_OLIVE", "charcoal": "WALNUT_BARK", "amber_gold": "BRONZE_ARMOR"},
        "legs_map": {"grey_mid": "CHARCOAL_PANT", "red": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "orange_brown": "WALNUT_BARK", "cyan_teal": "DEEP_MOSS"},
        "collar": ("hanfu_v", "TERRACOTTA"), "sash": ("broad_sash", "CHESTNUT_HIDE"),
        "hem_trim": None, "extras": {},
    },

    # =========================================================================
    # FIVE PROFESSIONS (5 NPCs)
    # =========================================================================
    "npc_nghe_kim_tho_ren_bc002": {
        # Dressed charcoal-indigo forge tunic + chestnut-leather smith apron (replaces bare WS shoulder harness!)
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 7,
        "head_map": {"charcoal": "HAIR_INK", "blue": "TERRACOTTA", "amber_gold": "BRONZE_ARMOR"},
        "torso_map": {"orange_brown": "CHESTNUT_HIDE", "amber_gold": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "white_light": "ASH_LINEN"},
        "legs_map": {"orange_brown": "CHARCOAL_PANT", "amber_gold": "WALNUT_BARK"},
        "collar": ("apron_bib", "CHESTNUT_HIDE"), "sash": ("broad_sash", "BURNT_AMBER"),
        "hem_trim": None, "extras": {"dress_bare_chest": "INK_SLATE", "apron_ramp": "CHESTNUT_HIDE"},
    },
    "npc_nghe_moc_lao_nong_bd076": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_CHESTNUT", "blue": "DEEP_MOSS", "orange_brown": "TEA_BROWN", "amber_gold": "REED_STRAW"},
        "torso_map": {"orange_brown": "DEEP_MOSS", "red": "SAGE_OLIVE", "amber_gold": "REED_STRAW", "blue": "SAGE_OLIVE"},
        "legs_map": {"orange_brown": "WALNUT_BARK", "blue": "CHARCOAL_PANT", "amber_gold": "TEA_BROWN"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("broad_sash", "CLAY_OCHRE"),
        "hem_trim": None, "extras": {"torso_tan_to": "WARM_HEMP"},
    },
    "npc_nghe_thuy_dai_phu_bb003": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "grey_mid": "PINE_SLATE", "blue": "CELADON_JADE"},
        "torso_map": {"blue": "CELADON_JADE", "orange_brown": "CHESTNUT_HIDE", "red": "WALNUT_BARK", "white_light": "MOON_IVORY", "amber_gold": "ANTIQUE_GOLD"},
        "legs_map": {"blue": "PINE_SLATE", "orange_brown": "WALNUT_BARK", "grey_mid": "OATMEAL_LINEN"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": "MOON_IVORY", "extras": {},
    },
    "npc_nghe_hoa_tuu_quan_ec001": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"red": "HAIR_CHESTNUT", "cyan_teal": "ANTIQUE_GOLD", "blue": "ANTIQUE_GOLD", "white_light": "CELADON_JADE"},
        "torso_map": {"pink_magenta": "WINE_BERRY", "cyan_teal": "OATMEAL_LINEN", "yellow_gold": "ANTIQUE_GOLD", "orange_brown": "TERRACOTTA_PEACH"},
        "legs_map": {"pink_magenta": "WINE_BERRY", "cyan_teal": "CELADON_JADE", "blue": "WINE_BERRY", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "CELADON_JADE"),
        "hem_trim": "OATMEAL_LINEN", "extras": {},
    },
    "npc_nghe_tho_tieu_dau_bb039": {
        # crown_protect_rows=7 protects his full hair crown & red ribbon (ZERO forehead bald-notch!)
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "cyan_teal": "RUSSET_CAPTAIN", "red": "TERRACOTTA", "grey_mid": "HAIR_INK"},
        "torso_map": {"cyan_teal": "RUSSET_CAPTAIN", "grey_mid": "WARM_HEMP", "orange_brown": "CHESTNUT_HIDE", "charcoal": "SMOKED_LEATHER"},
        "legs_map": {"charcoal": "CHARCOAL_PANT", "grey_mid": "SMOKED_LEATHER", "orange_brown": "WALNUT_BARK", "white_light": "WARM_HEMP"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("jade_belt", "BRONZE_ARMOR"),
        "hem_trim": None, "extras": {"protect_side_wood": True},
    },

    # =========================================================================
    # EXTENDED TOWN CROWD & SERVICES (6 NPCs)
    # =========================================================================
    "npc_ma_phu": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"blue": "TERRACOTTA", "red": "HAIR_CHESTNUT", "orange_brown": "HAIR_CHESTNUT", "charcoal": "HAIR_INK"},
        "torso_map": {"blue": "SADDLE_TAN", "white_light": "OATMEAL_LINEN", "red": "CHESTNUT_HIDE"},
        "legs_map": {"charcoal": "INDIGO_MARTIAL", "grey_mid": "ASH_BLUE", "white_light": "OATMEAL_LINEN", "blue": "INDIGO_MARTIAL"},
        "collar": ("hanfu_v", "CHESTNUT_HIDE"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {"torso_tan_to": "PINE_INDIGO", "legs_tan_to": "CHARCOAL_PANT"},
    },
    "npc_ngu_phu": {
        "face_mode": "hood_shadow", "skin_tone": "sun_bronze", "crown_protect_rows": 5,
        "head_map": {"orange_brown": "REED_STRAW", "warm_skin_tan": "REED_STRAW", "charcoal": "WALNUT_BARK"},
        "torso_map": {"orange_brown": "REED_STRAW", "yellow_gold": "REED_STRAW", "charcoal": "RIVER_INDIGO"},
        "legs_map": {"orange_brown": "RIVER_INDIGO", "charcoal": "PINE_INDIGO", "yellow_gold": "REED_STRAW"},
        "collar": None, "sash": ("monk_cord", "WALNUT_BARK"),
        "hem_trim": None, "extras": {"torso_tan_to": "REED_STRAW", "legs_tan_to": "RIVER_INDIGO", "head_tan_to": "REED_STRAW"},
    },
    "npc_dan_lang_nam": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "white_light": "OATMEAL_LINEN", "grey_mid": "INK_SLATE", "red": "HAIR_CHESTNUT"},
        "torso_map": {"orange_brown": "SAGE_OLIVE", "white_light": "OATMEAL_LINEN", "grey_mid": "WARM_HEMP", "charcoal": "DEEP_MOSS"},
        "legs_map": {"charcoal": "CHARCOAL_PANT", "grey_mid": "WALNUT_BARK", "white_light": "OATMEAL_LINEN", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "WALNUT_BARK"),
        "hem_trim": None, "extras": {"torso_tan_to": "SAGE_OLIVE", "legs_tan_to": "CHARCOAL_PANT"},
    },
    "npc_dan_lang_nu": {
        # Unified terracotta-peach Song-Ming village dress on BOTH front (D/R) and back (U)!
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"red": "HAIR_CHESTNUT", "cyan_teal": "CELADON_JADE", "white_light": "OATMEAL_LINEN", "green_jade": "CELADON_JADE"},
        "torso_map": {"cyan_teal": "TERRACOTTA_PEACH", "blue": "TERRACOTTA", "red": "TERRACOTTA_PEACH", "white_light": "OATMEAL_LINEN"},
        "legs_map": {"cyan_teal": "OATMEAL_LINEN", "white_light": "WARM_HEMP", "red": "OATMEAL_LINEN", "blue": "TERRACOTTA_PEACH"},
        "collar": ("hanfu_v", "OATMEAL_LINEN"), "sash": ("broad_sash", "SAGE_OLIVE"),
        "hem_trim": "SAGE_OLIVE", "extras": {},
    },
    "npc_thu_sinh": {
        # Song-Ming Moon-Ivory & Pine-Indigo Scholar Robe (completely distinct from WS bright green!)
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "green_jade": "PINE_INDIGO", "white_light": "MOON_IVORY", "amber_gold": "ANTIQUE_GOLD"},
        "torso_map": {"green_jade": "PINE_INDIGO", "blue": "RIVER_INDIGO", "white_light": "MOON_IVORY", "cyan_teal": "ASH_BLUE", "amber_gold": "ANTIQUE_GOLD"},
        "legs_map": {"green_jade": "PINE_INDIGO", "white_light": "MOON_IVORY", "blue": "MIDNIGHT_INDIGO", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("broad_sash", "ANTIQUE_GOLD"),
        "hem_trim": "MOON_IVORY", "extras": {},
    },
    "npc_linh_canh": {
        # River-Indigo & Bronze Song Garrison Guard Armor (distinct from raw WS grey-steel!)
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 11, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"blue": "IRON_STEEL", "white_light": "ANTIQUE_SILVER", "red": "CRIMSON_SONG", "orange_brown": "BRONZE_ARMOR"},
        "torso_map": {"blue": "PINE_INDIGO", "orange_brown": "BRONZE_ARMOR", "red": "CRIMSON_SONG", "green_jade": "CHARCOAL_PANT"},
        "legs_map": {"blue": "PINE_INDIGO", "orange_brown": "BRONZE_ARMOR", "green_jade": "CHARCOAL_PANT", "red": "CRIMSON_SONG"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("jade_belt", "CRIMSON_SONG"),
        "hem_trim": "BRONZE_ARMOR", "extras": {"protect_side_weapon": True, "torso_tan_to": "BRONZE_ARMOR"},
    },

    # =========================================================================
    # HUMANOID MOBS, ELITES, TRIALS & BOSSES (Spotless Faceless + Original HKH Palettes)
    # =========================================================================
    "mob_vo_dang_that_tiet": {
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "white_light": "MOON_IVORY", "cyan_teal": "PINE_SLATE"},
        "torso_map": {"white_light": "MIST_CELADON", "blue": "PINE_SLATE", "cyan_teal": "CELADON_JADE", "grey_mid": "MIST_CELADON"},
        "legs_map": {"white_light": "MIST_CELADON", "blue": "MIDNIGHT_INDIGO", "cyan_teal": "PINE_SLATE", "orange_brown": "WALNUT_BARK"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("broad_sash", "PINE_SLATE"),
        "hem_trim": None, "extras": {"strip_back_emblem": "PINE_SLATE"},
    },
    "mob_son_tac_bc003": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "yellow_gold": "TERRACOTTA", "orange_brown": "CHESTNUT_HIDE"},
        "torso_map": {"charcoal": "SMOKED_LEATHER", "yellow_gold": "BURNT_AMBER", "orange_brown": "CHESTNUT_HIDE", "blue": "CHARCOAL_PANT"},
        "legs_map": {"charcoal": "CHARCOAL_PANT", "blue": "OBSIDIAN_INK", "white_light": "WARM_HEMP", "grey_mid": "WARM_HEMP"},
        "collar": ("hanfu_v", "BURNT_AMBER"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {},
    },
    "mob_dao_khach_giang_ho": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "cyan_teal": "RUSSET_CAPTAIN", "red": "TERRACOTTA"},
        "torso_map": {"charcoal": "OBSIDIAN_INK", "cyan_teal": "DEEP_MOSS", "blue": "CHARCOAL_PANT", "white_light": "WARM_HEMP"},
        "legs_map": {"charcoal": "CHARCOAL_PANT", "blue": "OBSIDIAN_INK", "white_light": "WARM_HEMP", "grey_mid": "WARM_HEMP"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("broad_sash", "RUSSET_CAPTAIN"),
        "hem_trim": None, "extras": {},
    },
    "mob_thuong_khach_quan_dao": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "red": "BURNT_AMBER", "white_light": "WARM_HEMP", "blue": "IRON_STEEL"},
        "torso_map": {"charcoal": "INK_SLATE", "red": "RUSSET_CAPTAIN", "orange_brown": "BRONZE_ARMOR", "grey_mid": "IRON_STEEL"},
        "legs_map": {"charcoal": "OBSIDIAN_INK", "grey_mid": "WARM_HEMP", "white_light": "WARM_HEMP", "orange_brown": "WALNUT_BARK"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("broad_sash", "BURNT_AMBER"),
        "hem_trim": None, "extras": {"protect_side_weapon": True},
    },
    "mob_vo_tac_son_lam": {
        # Shaved head + mohawk topknot: bald_monk mode with crown_protect_rows=3 keeps topknot & wipes eyes+beard cleanly!
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 3, "max_face_h": 10,
        "head_map": {"charcoal": "HAIR_INK", "green_jade": "TEA_BROWN", "grey_mid": "HAIR_INK"},
        "torso_map": {"green_jade": "WALNUT_BARK", "blue": "SMOKED_LEATHER", "purple": "RUSSET_CAPTAIN", "grey_mid": "WARM_HEMP"},
        "legs_map": {"orange_brown": "CHARCOAL_PANT", "purple": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "white_light": "WARM_HEMP"},
        "collar": ("hanfu_v", "WARM_HEMP"), "sash": ("broad_sash", "TERRACOTTA"),
        "hem_trim": None, "extras": {"dress_bare_chest": "SMOKED_LEATHER"},
    },
    "mob_cung_thu_luc_lam": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 7, "max_face_h": 5,
        "head_map": {"blue": "BRONZE_ARMOR", "orange_brown": "WALNUT_BARK", "white_light": "IRON_STEEL", "yellow_gold": "BRONZE_ARMOR"},
        "torso_map": {"blue": "DEEP_MOSS", "red": "RUSSET_CAPTAIN", "white_light": "WARM_HEMP", "green_jade": "SAGE_OLIVE"},
        "legs_map": {"green_jade": "CHARCOAL_PANT", "blue": "SMOKED_LEATHER", "red": "RUSSET_CAPTAIN", "orange_brown": "WALNUT_BARK"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("broad_sash", "SMOKED_LEATHER"),
        "hem_trim": None, "extras": {"protect_side_weapon": True},
    },
    "mob_am_khi_thu_giang_ho": {
        "face_mode": "hood_shadow", "skin_tone": "hero_warm", "crown_protect_rows": 5,
        "head_map": {"orange_brown": "WALNUT_BARK", "blue": "OBSIDIAN_INK", "charcoal": "OBSIDIAN_INK"},
        "torso_map": {"charcoal": "MIDNIGHT_INDIGO", "blue": "OBSIDIAN_INK", "grey_mid": "INK_SLATE"},
        "legs_map": {"charcoal": "OBSIDIAN_INK", "cyan_teal": "PLUM_WINE", "grey_mid": "INK_SLATE"},
        "collar": None, "sash": ("broad_sash", "PLUM_WINE"),
        "hem_trim": None, "extras": {},
    },
    "mob_doc_su_mieu_cuong": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"purple": "MIDNIGHT_INDIGO", "blue": "ANTIQUE_SILVER", "white_light": "ANTIQUE_SILVER", "charcoal": "HAIR_INK"},
        "torso_map": {"cyan_teal": "VENOM_JADE", "red": "PLUM_WINE", "pink_magenta": "PLUM_WINE", "blue": "MIDNIGHT_INDIGO"},
        "legs_map": {"cyan_teal": "VENOM_JADE", "purple": "OBSIDIAN_INK"},
        "collar": ("miao_v", "ANTIQUE_SILVER"), "sash": ("broad_sash", "VENOM_JADE"),
        "hem_trim": None, "extras": {},
    },
    "mob_tinh_anh_thiet_huyet": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"blue": "CRIMSON_SONG", "charcoal": "HAIR_INK", "white_light": "IRON_STEEL", "grey_mid": "IRON_STEEL"},
        "torso_map": {"orange_brown": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "red": "CRIMSON_SONG", "grey_mid": "IRON_STEEL"},
        "legs_map": {"purple": "CHARCOAL_PANT", "orange_brown": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "grey_mid": "IRON_STEEL"},
        "collar": ("armor_gorget", "IRON_STEEL"), "sash": ("broad_sash", "CRIMSON_SONG"),
        "hem_trim": None, "extras": {"protect_side_weapon": True},
    },
    "mob_tinh_anh_tat_phong": {
        # Hood + upper eye-slit (y=6..8) + lower cloth veil (y=9..11) -> 100% spotless faceless eye-slit!
        "face_mode": "bandana_mask", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 4,
        "head_map": {"blue": "MIDNIGHT_INDIGO", "yellow_gold": "BRONZE_ARMOR", "purple": "OBSIDIAN_INK", "white_light": "IRON_STEEL"},
        "torso_map": {"blue": "MIDNIGHT_INDIGO", "red": "PLUM_WINE", "orange_brown": "BRONZE_ARMOR", "white_light": "ANTIQUE_SILVER"},
        "legs_map": {"blue": "OBSIDIAN_INK", "orange_brown": "SMOKED_LEATHER", "red": "PLUM_WINE"},
        "collar": ("hanfu_v", "ANTIQUE_SILVER"), "sash": ("broad_sash", "PLUM_WINE"),
        "hem_trim": None, "extras": {},
    },
    "mob_tinh_anh_doc_vu": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 8, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"blue": "ANTIQUE_SILVER", "cyan_teal": "VENOM_JADE", "purple": "MIDNIGHT_INDIGO", "white_light": "ANTIQUE_SILVER"},
        "torso_map": {"blue": "MIDNIGHT_INDIGO", "purple": "PLUM_WINE", "pink_magenta": "PLUM_WINE", "cyan_teal": "VENOM_JADE"},
        "legs_map": {"blue": "OBSIDIAN_INK", "cyan_teal": "VENOM_JADE", "pink_magenta": "PLUM_WINE", "orange_brown": "SMOKED_LEATHER"},
        "collar": ("miao_v", "ANTIQUE_SILVER"), "sash": ("broad_sash", "VENOM_JADE"),
        "hem_trim": "VENOM_JADE", "extras": {},
    },
    "mob_ta_giao_do": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "has_headband": True, "crown_protect_rows": 5, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "red": "CRIMSON_SONG", "cyan_teal": "OBSIDIAN_INK", "grey_mid": "IRON_STEEL"},
        "torso_map": {"charcoal": "OBSIDIAN_INK", "cyan_teal": "SMOKED_LEATHER", "red": "CRIMSON_SONG", "amber_gold": "BRONZE_ARMOR"},
        "legs_map": {"orange_brown": "SMOKED_LEATHER", "charcoal": "OBSIDIAN_INK", "blue": "CHARCOAL_PANT", "white_light": "WARM_HEMP"},
        "collar": ("hanfu_v", "CRIMSON_SONG"), "sash": ("broad_sash", "BURNT_AMBER"),
        "hem_trim": None, "extras": {},
    },
    "mob_co_lo_ho_ve": {
        # crown_protect_rows=14 protects entire plumed iron helmet dome (ZERO skin conehead!)
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 14, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"charcoal": "IRON_STEEL", "white_light": "ANTIQUE_SILVER", "grey_mid": "IRON_STEEL", "yellow_gold": "BRONZE_ARMOR", "amber_gold": "BRONZE_ARMOR", "orange_brown": "BRONZE_ARMOR", "warm_skin_tan": "BRONZE_ARMOR"},
        "torso_map": {"orange_brown": "BRONZE_ARMOR", "white_light": "IRON_STEEL", "grey_mid": "INK_SLATE", "amber_gold": "ANTIQUE_GOLD"},
        "legs_map": {"orange_brown": "SMOKED_LEATHER", "grey_mid": "IRON_STEEL", "white_light": "WARM_HEMP", "blue": "CHARCOAL_PANT"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("jade_belt", "CRIMSON_SONG"),
        "hem_trim": None, "extras": {"protect_side_weapon": True, "head_tan_to": "BRONZE_ARMOR"},
    },

    # --- Bosses (Humanoid) ---
    "boss_gold_metal": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 5, "max_face_h": 6,
        "head_map": {"red": "BURNT_AMBER", "grey_mid": "HAIR_SILVER", "charcoal": "HAIR_GREY", "white_light": "HAIR_SILVER"},
        "torso_map": {"orange_brown": "BRONZE_ARMOR", "charcoal": "OBSIDIAN_INK", "amber_gold": "ANTIQUE_GOLD", "red": "CRIMSON_SONG"},
        "legs_map": {"orange_brown": "SMOKED_LEATHER", "grey_mid": "IRON_STEEL", "charcoal": "OBSIDIAN_INK"},
        "collar": ("armor_gorget", "ANTIQUE_GOLD"), "sash": ("jade_belt", "CRIMSON_SONG"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "boss_gold_wood": {
        # Antler crown protected (9 rows) + bare chest dressed in venom-jade Miao shaman vest!
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 9, "max_face_h": 6, "tall_headpiece": True,
        "head_map": {"grey_mid": "ANTIQUE_SILVER", "orange_brown": "BRONZE_ARMOR", "red": "VENOM_JADE", "white_light": "ANTIQUE_SILVER", "yellow_gold": "ANTIQUE_GOLD", "amber_gold": "BRONZE_ARMOR"},
        "torso_map": {"grey_mid": "VENOM_JADE", "orange_brown": "WALNUT_BARK", "white_light": "WARM_HEMP", "green_jade": "EMERALD_JADE"},
        "legs_map": {"blue": "DEEP_MOSS", "orange_brown": "WALNUT_BARK", "red": "TERRACOTTA"},
        "collar": ("miao_v", "ANTIQUE_GOLD"), "sash": ("broad_sash", "VENOM_JADE"),
        "hem_trim": None, "extras": {"dress_bare_chest": "DEEP_MOSS"},
    },
    "boss_gold_water": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "cyan_teal": "CELADON_JADE", "grey_mid": "ANTIQUE_SILVER"},
        "torso_map": {"cyan_teal": "PINE_INDIGO", "charcoal": "MIDNIGHT_INDIGO", "white_light": "MOON_IVORY", "amber_gold": "ANTIQUE_SILVER"},
        "legs_map": {"cyan_teal": "PINE_INDIGO", "white_light": "MOON_IVORY", "grey_mid": "CLOUD_MIST", "charcoal": "MIDNIGHT_INDIGO"},
        "collar": ("hanfu_v", "MOON_IVORY"), "sash": ("jade_belt", "CELADON_JADE"),
        "hem_trim": "MOON_IVORY", "extras": {},
    },
    "boss_gold_fire": {
        # crown_protect_rows=8 keeps his golden Lama mitre crown 100% intact!
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 8, "max_face_h": 6, "tall_headpiece": True,
        "head_map": {"orange_brown": "BURNT_AMBER", "amber_gold": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD", "red": "CRIMSON_SONG"},
        "torso_map": {"red": "CRIMSON_SONG", "orange_brown": "BURNT_AMBER", "amber_gold": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD"},
        "legs_map": {"red": "BURGUNDY_SILK", "orange_brown": "BURNT_AMBER", "grey_mid": "WARM_HEMP", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("kasaya", "ANTIQUE_GOLD"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "boss_gold_earth": {
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 5, "max_face_h": 7,
        "head_map": {"charcoal": "HAIR_INK", "blue": "IRON_STEEL", "red": "TERRACOTTA"},
        "torso_map": {"orange_brown": "BRONZE_ARMOR", "amber_gold": "ANTIQUE_GOLD", "red": "RUSSET_CAPTAIN", "blue": "IRON_STEEL"},
        "legs_map": {"blue": "CHARCOAL_PANT", "orange_brown": "BRONZE_ARMOR", "charcoal": "OBSIDIAN_INK", "grey_mid": "IRON_STEEL"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("broad_sash", "RUSSET_CAPTAIN"),
        "hem_trim": None, "extras": {"protect_side_weapon": True},
    },
    "boss_ho_kinh_kim_cang": {
        # crown_protect_rows=10 preserves his tall headband & crown ornament above his forehead!
        "face_mode": "clean", "skin_tone": "sun_bronze", "crown_protect_rows": 10, "max_face_h": 6, "tall_headpiece": True,
        "head_map": {"cyan_teal": "IRON_STEEL", "white_light": "ANTIQUE_SILVER", "amber_gold": "BRONZE_ARMOR", "charcoal": "IRON_STEEL", "orange_brown": "BRONZE_ARMOR"},
        "torso_map": {"orange_brown": "CLAY_OCHRE", "cyan_teal": "IRON_STEEL", "charcoal": "OBSIDIAN_INK", "amber_gold": "BRONZE_ARMOR"},
        "legs_map": {"charcoal": "OBSIDIAN_INK", "grey_mid": "IRON_STEEL", "white_light": "WARM_HEMP", "cyan_teal": "INK_SLATE", "orange_brown": "WALNUT_BARK"},
        "collar": ("armor_gorget", "BRONZE_ARMOR"), "sash": ("broad_sash", "CINNABAR_MONK"),
        "hem_trim": None, "extras": {"head_tan_to": "BRONZE_ARMOR"},
    },
    "boss_huyet_cot_ma_quan": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 6, "max_face_h": 5,
        "head_map": {"charcoal": "HAIR_INK", "grey_mid": "HAIR_GREY", "white_light": "ANTIQUE_SILVER", "cyan_teal": "CRIMSON_SONG"},
        "torso_map": {"charcoal": "OBSIDIAN_INK", "white_light": "ASH_LINEN", "cyan_teal": "BURGUNDY_SILK", "blue": "PLUM_WINE"},
        "legs_map": {"charcoal": "OBSIDIAN_INK", "cyan_teal": "BURGUNDY_SILK", "blue": "MIDNIGHT_INDIGO", "white_light": "ASH_LINEN", "purple": "PLUM_WINE"},
        "collar": ("hanfu_v", "CRIMSON_SONG"), "sash": ("jade_belt", "CRIMSON_SONG"),
        "hem_trim": "CRIMSON_SONG", "extras": {},
    },
    "boss_xich_thiet_lo_chu": {
        "face_mode": "hood_shadow", "skin_tone": "sun_bronze", "crown_protect_rows": 6,
        "head_map": {"red": "CRIMSON_SONG", "orange_brown": "BURNT_AMBER", "amber_gold": "ANTIQUE_GOLD", "blue": "OBSIDIAN_INK"},
        "torso_map": {"red": "BURGUNDY_SILK", "orange_brown": "BURNT_AMBER", "amber_gold": "ANTIQUE_GOLD", "yellow_gold": "ANTIQUE_GOLD", "blue": "OBSIDIAN_INK"},
        "legs_map": {"red": "BURGUNDY_SILK", "amber_gold": "BRONZE_ARMOR", "grey_mid": "IRON_STEEL", "yellow_gold": "ANTIQUE_GOLD", "blue": "OBSIDIAN_INK"},
        "collar": ("hanfu_v", "ANTIQUE_GOLD"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "boss_van_doc_duoc_vuong": {
        "face_mode": "clean", "skin_tone": "fair_jade", "crown_protect_rows": 9, "max_face_h": 5, "tall_headpiece": True,
        "head_map": {"blue": "MIDNIGHT_INDIGO", "pink_magenta": "PLUM_WINE", "cyan_teal": "VENOM_JADE", "purple": "ANTIQUE_SILVER"},
        "torso_map": {"blue": "MIDNIGHT_INDIGO", "cyan_teal": "VENOM_JADE", "purple": "PLUM_WINE", "pink_magenta": "PLUM_WINE"},
        "legs_map": {"blue": "OBSIDIAN_INK", "cyan_teal": "VENOM_JADE", "pink_magenta": "PLUM_WINE"},
        "collar": ("miao_v", "VENOM_JADE"), "sash": ("jade_belt", "ANTIQUE_SILVER"),
        "hem_trim": "VENOM_JADE", "extras": {},
    },
    "boss_tu_bao_trang_chu": {
        # crown_protect_rows=4 protects his sculpted silver hair dome (ZERO bald conehead!)
        "face_mode": "clean", "skin_tone": "elder_warm", "crown_protect_rows": 4, "max_face_h": 7,
        "head_map": {"orange_brown": "HAIR_GREY", "red": "BURGUNDY_SILK", "grey_mid": "HAIR_SILVER", "white_light": "HAIR_SILVER", "yellow_gold": "ANTIQUE_GOLD"},
        "torso_map": {"charcoal": "BURGUNDY_SILK", "blue": "MIDNIGHT_INDIGO", "yellow_gold": "ANTIQUE_GOLD", "orange_brown": "BRONZE_ARMOR"},
        "legs_map": {"blue": "OBSIDIAN_INK", "charcoal": "BURGUNDY_SILK", "orange_brown": "ANTIQUE_GOLD", "red": "CRIMSON_SONG", "yellow_gold": "ANTIQUE_GOLD"},
        "collar": ("official_round", "ANTIQUE_GOLD"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
    "boss_vo_lam_loi_chu": {
        # crown_protect_rows=8 keeps his dark hair & jade crown intact while wiping eyes+mouth at y=8..12!
        "face_mode": "clean", "skin_tone": "hero_warm", "crown_protect_rows": 8, "max_face_h": 5,
        "head_map": {"blue": "MIDNIGHT_INDIGO", "green_jade": "BRONZE_ARMOR", "red": "CRIMSON_SONG", "orange_brown": "ANTIQUE_GOLD"},
        "torso_map": {"blue": "PINE_INDIGO", "green_jade": "EMERALD_JADE", "pink_magenta": "CRIMSON_SONG", "purple": "PLUM_WINE"},
        "legs_map": {"purple": "OBSIDIAN_INK", "green_jade": "PINE_SLATE", "blue": "MIDNIGHT_INDIGO", "pink_magenta": "CRIMSON_SONG"},
        "collar": ("armor_gorget", "ANTIQUE_GOLD"), "sash": ("jade_belt", "ANTIQUE_GOLD"),
        "hem_trim": "ANTIQUE_GOLD", "extras": {},
    },
}
