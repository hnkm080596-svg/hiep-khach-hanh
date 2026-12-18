#!/usr/bin/env python3
"""Build canonical Wuxia v3.4 unified DAG scroll dataset (42 manuals: 15 Heart Methods + 27 Bi Kip Vo Hoc)
and synchronize all VI/EN locale keys for scrolls, DAG nodes, passives, and skills.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = REPO_ROOT / "src/data/xinfa/portedXinfaDataset.json"
VI_JSON = REPO_ROOT / "src/locales/vi.json"
EN_JSON = REPO_ROOT / "src/locales/en.json"


def make_node(
    node_id: str,
    name_vi: str,
    name_en: str,
    *,
    is_root: bool = False,
    prereqs: list[str] | None = None,
    max_level: int = 5,
    cost: int = 40,
    flat: dict[str, float] | None = None,
    pct: dict[str, float] | None = None,
    px: dict[str, float] | None = None,
    skill_id: str | None = None,
    passive_id: str | None = None,
    x: int = 260,
    y: int = 40,
) -> dict[str, Any]:
    return {
        "id": node_id,
        "nameVi": name_vi,
        "nameEn": name_en,
        "isRoot": is_root,
        "prereqNodeIds": prereqs or [],
        "maxLevel": 1 if passive_id else max_level,
        "insightCostPerLevel": 0 if is_root else cost,
        "flatStats": flat or {},
        "pctStats": pct or {},
        "pianxiang": px or {},
        "unlockSkillId": skill_id,
        "unlockPassiveId": passive_id,
        "x": x,
        "y": y,
    }


def make_passive(
    pid: str,
    name_vi: str,
    name_en: str,
    desc_vi: str,
    desc_en: str,
    *,
    main_only: bool = False,
    flat: dict[str, float] | None = None,
    pct: dict[str, float] | None = None,
    px: dict[str, float] | None = None,
    tags: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "id": pid,
        "nameVi": name_vi,
        "nameEn": name_en,
        "descVi": desc_vi,
        "descEn": desc_en,
        "autoActivateOnEquip": True,
        "mainOnly": main_only,
        "flatStats": flat or {},
        "pctStats": pct or {},
        "pianxiang": px or {},
        "specialEffectTags": tags or [],
    }


def make_skill(
    sid: str,
    name_vi: str,
    name_en: str,
    desc_vi: str,
    desc_en: str,
    *,
    slot_type: str,
    skill_tier: str,
    weapon_type: str,
    pianxiang: str,
    wei_li: int,
    mp_cost: int,
    cooldown_sec: float,
    mult: float,
    pierce: float,
    tags: list[str],
    has_intrinsic_parry: bool = False,
    parry_mp_cost: int = 0,
) -> dict[str, Any]:
    return {
        "id": sid,
        "nameVi": name_vi,
        "nameEn": name_en,
        "descVi": desc_vi,
        "descEn": desc_en,
        "slotType": slot_type,
        "skillTier": skill_tier,
        "isParrySkill": has_intrinsic_parry,
        "hasIntrinsicParry": has_intrinsic_parry,
        "parryMpCost": parry_mp_cost,
        "weaponType": weapon_type,
        "requiredWeaponTypes": [weapon_type],
        "pianxiang": pianxiang,
        "weiLi": wei_li,
        "mpCost": mp_cost,
        "cooldownSec": cooldown_sec,
        "damageMultiplier": mult,
        "armorPierceFraction": pierce,
        "tags": tags,
    }


def build_heart_methods() -> list[dict[str, Any]]:
    """Build all 15 canonical Heart Methods (0 active skills, 2-3 realtime passives each, 0 EXCHANGE_PIANXIANG)."""
    return [
        # 1. Co Ban Noi Cong (T1 yang)
        {
            "id": "co_ban_noi_cong",
            "manualCategory": "heart_method",
            "nameVi": "Cơ Bản Nội Công",
            "nameEn": "Basic Inner Art",
            "sourceGame": "HiepKhachHanh Canonical Starter v3.4",
            "sectId": None,
            "tier": 1,
            "primaryPianxiang": "yang",
            "chuThienPerSec": 0.45,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("cbnc_root", "Khởi Mạch Điều Tức", "Meridian Awakening", is_root=True, flat={"tiLi": 1, "shenFa": 1, "genGu": 1, "neiLi": 1, "zhiJue": 1, "jingJue": 1, "maxHp": 30, "maxMp": 20, "flatHpRegenPerTick": 4, "flatMpRegenPerTick": 3}, px={"yang": 1, "yin": 1}, x=260, y=40),
                make_node("cbnc_luyen_hinh", "Luyện Hình Cố Cốt", "Forge Frame and Bone", prereqs=["cbnc_root"], cost=40, flat={"tiLi": 2, "genGu": 2, "maxHp": 25}, x=110, y=150),
                make_node("cbnc_dieu_khi", "Điều Khí Quy Đan", "Circulate Qi to Dantian", prereqs=["cbnc_root"], cost=40, flat={"neiLi": 2, "jingJue": 2, "maxMp": 18}, x=260, y=150),
                make_node("cbnc_khinh_than", "Khinh Thân Minh Mục", "Light Body Clear Sight", prereqs=["cbnc_root"], cost=40, flat={"shenFa": 2, "zhiJue": 2, "maxHp": 15, "maxMp": 12}, x=410, y=150),
                make_node("cbnc_duong_huyet", "Dưỡng Huyết Tráng Cân", "Nourish Blood and Sinew", prereqs=["cbnc_luyen_hinh"], cost=65, flat={"tiLi": 2, "genGu": 2, "maxHp": 35}, x=110, y=270),
                make_node("cbnc_tinh_than", "Tĩnh Thần Thủ Nhất", "Still Mind Guard Unity", prereqs=["cbnc_dieu_khi"], cost=65, flat={"neiLi": 2, "jingJue": 2, "maxMp": 22}, x=260, y=270),
                make_node("cbnc_linh_giac", "Linh Giác Thông Mạch", "Keen Sense Open Meridians", prereqs=["cbnc_khinh_than"], cost=65, flat={"shenFa": 2, "zhiJue": 2, "maxHp": 20, "maxMp": 15}, x=410, y=270),
                make_node("cbnc_psv_co_ban", "Cố Bản Thổ Nạp", "Consolidate Foundation Breath", prereqs=["cbnc_duong_huyet", "cbnc_linh_giac"], cost=90, passive_id="psv_co_ban", x=175, y=390),
                make_node("cbnc_psv_boi_nguyen", "Bồi Nguyên Đạo Dẫn", "Nourish Origin Qi Guidance", prereqs=["cbnc_tinh_than", "cbnc_linh_giac"], cost=90, passive_id="psv_boi_nguyen", x=345, y=390),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "psv_co_ban",
                    "Cố Bản Thổ Nạp",
                    "Consolidate Foundation Breath",
                    "Mỗi nhịp chiến đấu 2 giây hồi 10 + 1% Khí Huyết tối đa; ngoài giao chiến gấp đôi tốc độ hồi Khí Huyết tự nhiên.",
                    "Every 2s in combat restores 10 + 1% Max HP; doubles natural out-of-combat HP recovery.",
                    flat={"flatHpRegenPerTick": 10},
                    pct={"regenHpTurnPct": 0.01},
                    tags=["co_ban_tho_nap", "ooc_regen_x2"],
                ),
                make_passive(
                    "psv_boi_nguyen",
                    "Bồi Nguyên Đạo Dẫn",
                    "Nourish Origin Qi Guidance",
                    "Mỗi nhịp chiến đấu 2 giây hồi 6 + 1.5% Nội Lực tối đa; giảm 10% hao Nội Lực cho 6 chiêu cơ bản Xuất Thân.",
                    "Every 2s in combat restores 6 + 1.5% Max MP; reduces MP cost of the 6 Origin Basic Auto skills by 10%.",
                    flat={"flatMpRegenPerTick": 6},
                    pct={"regenMpTurnPct": 0.015},
                    tags=["boi_nguyen_dao_dan", "origin_basic_mp_discount_10pct"],
                ),
            ],
        },
        # 2. Thieu Lam Thien Tong Van Thu (T2 gang, legacy alias thieu_lam_la_han_phuc_ma_cong)
        {
            "id": "thieu_lam_thien_tong_van_thu",
            "manualCategory": "heart_method",
            "nameVi": "Thiền Tông Văn Thư",
            "nameEn": "Chan Scripture Heart Method",
            "sourceGame": "XiaYiZhanJiangHu1 Shaolin T2 Port v3.4",
            "sectId": "sect_thieu_lam",
            "tier": 2,
            "primaryPianxiang": "gang",
            "chuThienPerSec": 0.70,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("tltt_root", "Thiền Tông Khởi Đề", "Chan Foundation", is_root=True, flat={"genGu": 2, "tiLi": 2, "maxHp": 55, "maxMp": 20, "flatHpRegenPerTick": 8, "flatMpRegenPerTick": 4}, px={"gang": 4}, x=260, y=40),
                make_node("tltt_can_cot", "Thiền Cốt Dưỡng Khí", "Chan Bone Qi", prereqs=["tltt_root"], cost=75, flat={"genGu": 3, "maxHp": 50}, px={"gang": 3}, x=140, y=155),
                make_node("tltt_dinh_luc", "La Hán Tĩnh Tâm", "Arhat Serenity", prereqs=["tltt_root"], cost=75, flat={"tiLi": 3, "neiLi": 2, "maxMp": 25}, px={"gang": 3}, x=380, y=155),
                make_node("tltt_tinh_tien", "Thiền Định Quán Thông", "Meditative Penetration", prereqs=["tltt_can_cot", "tltt_dinh_luc"], cost=110, flat={"genGu": 3, "tiLi": 3, "maxHp": 65}, px={"gang": 4}, x=260, y=260),
                make_node("tltt_psv_khi_lieu", "Thiền Tâm Khí Liệu", "Chan Heart Qi Mending", prereqs=["tltt_can_cot", "tltt_tinh_tien"], cost=150, passive_id="passive_tl_thien_tam_khi_lieu", x=165, y=380),
                make_node("tltt_psv_dinh_than", "La Hán Định Thân", "Arhat Steadfast Stance", prereqs=["tltt_dinh_luc", "tltt_tinh_tien"], cost=150, passive_id="passive_tl_la_han_dinh_than", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_tl_thien_tam_khi_lieu",
                    "Thiền Tâm Khí Liệu",
                    "Chan Heart Qi Mending",
                    "Mỗi nhịp 2 giây hồi 1.5% Khí Huyết đã mất; đòn Võ Kỹ trúng địch hồi 1.5% Khí Huyết tối đa và 2% Nội Lực tối đa (hồi 1.2 giây).",
                    "Every 2s restores 1.5% Missing HP; Auto hits restore 1.5% Max HP and 2% Max MP (1.2s ICD).",
                    tags=["thien_tam_khi_lieu", "chan_sustain"],
                ),
                make_passive(
                    "passive_tl_la_han_dinh_than",
                    "La Hán Định Thân",
                    "Arhat Steadfast Stance",
                    "Đòn Võ Kỹ trúng đích tích tầng Thiền Định trong 4 giây (tối đa 5 tầng), mỗi tầng tăng 2% Tốc Độ Đánh và giảm 2% sát thương nhận vào.",
                    "Auto hits stack Chan Focus for 4s (max 5): +2% Attack Speed and -2% damage taken per stack.",
                    tags=["la_han_dinh_than"],
                ),
            ],
        },
        # 3. Thieu Lam Kim Chung Trao (T3 gang)
        {
            "id": "thieu_lam_kim_chung_trao",
            "manualCategory": "heart_method",
            "nameVi": "Kim Chung Tráo",
            "nameEn": "Golden Bell Cover",
            "sourceGame": "XiaYiZhanJiangHu1 Shaolin T3 Port v3.4",
            "sectId": "sect_thieu_lam",
            "tier": 3,
            "primaryPianxiang": "gang",
            "chuThienPerSec": 1.00,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("tlkc_root", "Kim Chung Khai Tráo", "Golden Bell Mantra", is_root=True, flat={"genGu": 3, "blockRating": 8, "maxHp": 85, "flatHpRegenPerTick": 12, "flatMpRegenPerTick": 5}, px={"gang": 6}, x=260, y=40),
                make_node("tlkc_hoanh_luyen", "Hoành Luyện Ngoại Công", "Iron Body Conditioning", prereqs=["tlkc_root"], cost=110, flat={"genGu": 4, "tiLi": 3, "maxHp": 75}, px={"gang": 4}, x=140, y=155),
                make_node("tlkc_kim_cang", "Kim Cang Thiết Bích", "Vajra Rampart", prereqs=["tlkc_root"], cost=110, flat={"blockRating": 10, "jingJue": 3, "maxHp": 70}, px={"gang": 4}, x=380, y=155),
                make_node("tlkc_chan_dong", "Chung Minh Chấn Nhạc", "Bell Resonance", prereqs=["tlkc_hoanh_luyen", "tlkc_kim_cang"], cost=155, flat={"genGu": 4, "tiLi": 4, "maxHp": 95}, px={"gang": 6}, x=260, y=260),
                make_node("tlkc_psv_hoanh_luyen", "Hoành Luyện Kim Chung", "Golden Bell Ward", prereqs=["tlkc_hoanh_luyen", "tlkc_chan_dong"], cost=210, passive_id="passive_tl_hoanh_luyen_kim_chung", x=165, y=380),
                make_node("tlkc_psv_no_muc", "Kim Cang Nộ Mục", "Vajra Wrath Glare", prereqs=["tlkc_kim_cang", "tlkc_chan_dong"], cost=210, passive_id="passive_tl_kim_cang_no_muc", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_tl_hoanh_luyen_kim_chung",
                    "Hoành Luyện Kim Chung",
                    "Golden Bell Ward",
                    "Vào chiến đấu nhận Hộ Thuẫn 15% Khí Huyết tối đa, tự tái tạo sau 10 giây không trúng đòn (hồi 14 giây); khi còn Hộ Thuẫn tăng 12% sát thương Ngoại Công.",
                    "Enter combat with a 15% Max HP Ward that reforms after 10s unhit (14s CD); while Ward > 0, gain +12% External Damage.",
                    tags=["hoanh_luyen_kim_chung", "start_hudun"],
                ),
                make_passive(
                    "passive_tl_kim_cang_no_muc",
                    "Kim Cang Nộ Mục",
                    "Vajra Wrath Glare",
                    "Phản 15% sát thương trực tiếp lên kẻ đánh; chỉ khi Hộ Thuẫn vỡ (không kích từ Phản Kích [Q]) phát sóng chấn Ngoại Công phạm vi 135px gây max(35, 30 + 4.5 × Căn Cốt) sát thương kèm khựng 0.6 giây (hồi 6 giây).",
                    "Reflects 15% direct hit damage to attacker; only on Ward break (never from [Q] Parry) unleashes a 135px External AoE shockwave dealing max(35, 30 + 4.5 × Gen Gu) damage plus 0.6s stagger (6s ICD).",
                    tags=["kim_cang_no_muc", "thorns_reflect_15pct"],
                ),
            ],
        },
        # 4. Thieu Lam Cuu Duong Cong (T4 yang)
        {
            "id": "thieu_lam_cuu_duong_cong",
            "manualCategory": "heart_method",
            "nameVi": "Thiếu Lâm Cửu Dương",
            "nameEn": "Shaolin Nine Yang Art",
            "sourceGame": "XiaYiZhanJiangHu1 Shaolin T4 Port v3.4",
            "sectId": "sect_thieu_lam",
            "tier": 4,
            "primaryPianxiang": "yang",
            "chuThienPerSec": 1.40,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("tlcd_root", "Lăng Già Khai Quyển", "Lankavatara Verse", is_root=True, flat={"genGu": 4, "neiLi": 4, "maxHp": 115, "maxMp": 45, "flatHpRegenPerTick": 16, "flatMpRegenPerTick": 9}, px={"yang": 8}, x=260, y=40),
                make_node("tlcd_chan_duong", "Thuần Dương Quán Mạch", "Yang Meridian Surge", prereqs=["tlcd_root"], cost=160, flat={"neiLi": 5, "tiLi": 4, "maxMp": 50}, px={"yang": 6}, x=140, y=155),
                make_node("tlcd_phat_son", "Thanh Phong Hộ Thể", "Breeze Over Mountain", prereqs=["tlcd_root"], cost=160, flat={"genGu": 5, "jingJue": 4, "maxHp": 100}, px={"yang": 6}, x=380, y=155),
                make_node("tlcd_tu_sinh", "Cửu Dương Tự Sinh", "Nine Yang Self-Renewal", prereqs=["tlcd_chan_duong", "tlcd_phat_son"], cost=220, flat={"genGu": 5, "neiLi": 5, "maxHp": 120, "maxMp": 55}, px={"yang": 8}, x=260, y=260),
                make_node("tlcd_psv_thanh_phong", "Thanh Phong Phất Sơn", "Soft Breeze Brushing Peak", prereqs=["tlcd_phat_son", "tlcd_tu_sinh"], cost=290, passive_id="passive_tl_thanh_phong_phat_son", x=165, y=380),
                make_node("tlcd_psv_lang_gia", "Lăng Già Cửu Dương", "Lankavatara Nine Yang", prereqs=["tlcd_chan_duong", "tlcd_tu_sinh"], cost=290, passive_id="passive_tl_lang_gia_cuu_duong", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_tl_thanh_phong_phat_son",
                    "Thanh Phong Phất Sơn",
                    "Soft Breeze Brushing Peak",
                    "Giảm 18% sát thương Âm và Độc (gồm cả Độc Vụ và vùng độc) cùng 8% mọi sát thương nhận vào; khi bị đánh hồi 4% Nội Lực tối đa (hồi 1.2 giây).",
                    "-18% Yin/Poison damage taken (including poison mist/ground zones) and -8% all damage taken; on hit restores 4% Max MP (1.2s ICD).",
                    pct={"damageTakenReductionPct": 0.08},
                    tags=["thanh_phong_phat_son", "anti_yin_poison_18"],
                ),
                make_passive(
                    "passive_tl_lang_gia_cuu_duong",
                    "Lăng Già Cửu Dương",
                    "Lankavatara Nine Yang",
                    "Khi Nội Lực từ 50% trở lên, Võ Kỹ tăng 14% sát thương Dương và Cương cùng 10% Tốc Độ Đánh; khi Khí Huyết dưới 35% hồi 18% Khí Huyết tối đa và giải chậm, giải độc (hồi 22 giây).",
                    "While MP >= 50%, Auto deals +14% Yang/Gang damage and gains +10% Attack Speed; below 35% HP heals 18% Max HP and cleanses slow/poison (22s CD).",
                    tags=["lang_gia_cuu_duong"],
                ),
            ],
        },
        # 5. Thieu Lam Dich Can Kinh (T5 gang, NO EXCHANGE_PIANXIANG)
        {
            "id": "thieu_lam_dich_can_kinh",
            "manualCategory": "heart_method",
            "nameVi": "Dịch Cân Kinh",
            "nameEn": "Tendon Changing Classic",
            "sourceGame": "XiaYiZhanJiangHu1 Shaolin T5 Port v3.4",
            "sectId": "sect_thieu_lam",
            "tier": 5,
            "primaryPianxiang": "gang",
            "chuThienPerSec": 1.80,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("tldc_root", "Dịch Cân Tổng Cương", "Tendon Classic Root", is_root=True, flat={"genGu": 5, "tiLi": 5, "neiLi": 5, "maxHp": 150, "maxMp": 65, "flatHpRegenPerTick": 22, "flatMpRegenPerTick": 12}, px={"gang": 10}, x=260, y=40),
                make_node("tldc_thoai_cot", "Thoát Thai Hoán Cốt", "Marrow Renewal", prereqs=["tldc_root"], cost=230, flat={"genGu": 6, "maxHp": 140}, px={"gang": 8}, x=115, y=155),
                make_node("tldc_phat_quang", "Phật Quang Phổ Chiếu", "Buddha Light Radiance", prereqs=["tldc_root"], cost=230, flat={"tiLi": 6, "zhiJue": 5, "maxMp": 65}, px={"gang": 8}, x=260, y=155),
                make_node("tldc_kim_than", "Bất Hoại Kim Thân", "Indestructible Vajra", prereqs=["tldc_root"], cost=230, flat={"neiLi": 6, "jingJue": 5, "maxHp": 120}, px={"gang": 8}, x=405, y=155),
                make_node("tldc_psv_tay_tuy", "Dịch Cân Tẩy Tủy", "Tendon and Marrow Cleansing", prereqs=["tldc_thoai_cot"], cost=340, passive_id="passive_tl_dich_can_tay_tuy", x=115, y=315),
                make_node("tldc_psv_ban_nhuoc", "Bàn Nhược Phá Chướng", "Prajna Barrier Breaker", prereqs=["tldc_phat_quang"], cost=340, passive_id="passive_tl_ban_nhuoc_pha_chuong", x=260, y=315),
                make_node("tldc_psv_bat_hoai", "Tẩy Tủy Bất Hoại", "Indestructible Marrow (Main)", prereqs=["tldc_thoai_cot", "tldc_phat_quang", "tldc_kim_than"], cost=420, passive_id="passive_tl_tay_tuy_bat_hoai", x=405, y=315),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_tl_dich_can_tay_tuy",
                    "Dịch Cân Tẩy Tủy",
                    "Tendon and Marrow Cleansing",
                    "Mỗi nhịp 2 giây hồi 3% Khí Huyết tối đa và 3% Nội Lực tối đa; giảm 20% hao Nội Lực chiêu thức; miễn nhiễm hoàn toàn giảm Tốc Độ Đánh, làm chậm, phá giáp và trúng độc.",
                    "Every 2s restores 3% Max HP & 3% Max MP; -20% Skill MP cost; full immunity to AS slow, move slow, armor shred, and poison.",
                    pct={"regenHpTurnPct": 0.03, "regenMpTurnPct": 0.03, "mpCostReductionRate": 0.20},
                    tags=["dich_can_tay_tuy", "DEBUFF_IMMUNE", "debuff_immune_all"],
                ),
                make_passive(
                    "passive_tl_ban_nhuoc_pha_chuong",
                    "Bàn Nhược Phá Chướng",
                    "Prajna Barrier Breaker",
                    "Võ Kỹ gây -4% phòng ngự lên địch trong 6 giây (tối đa 3 tầng); tăng 8% sát thương với mỗi loại bất lợi đang có trên mục tiêu (tối đa 24%) và tăng 12% Xuyên Giáp.",
                    "Auto applies -4% defense for 6s (max 3 stacks); +8% damage per distinct active debuff type on target (max +24%) plus +12% Armor Penetration.",
                    pct={"armorPenRate": 0.12},
                    tags=["ban_nhuoc_pha_chuong"],
                ),
                make_passive(
                    "passive_tl_tay_tuy_bat_hoai",
                    "Tẩy Tủy Bất Hoại",
                    "Indestructible Marrow",
                    "Chỉ kích hoạt khi vận hành làm Chủ Tâm Pháp: mọi đòn Võ Kỹ trúng đích phát sóng chấn Phật Quang phạm vi 115px gây 30% sát thương lan tỏa và tăng 12% Nội Phòng.",
                    "Main Heart Method only: every Auto hit radiates a 115px Buddha Light AoE shockwave for 30% splash damage and grants +12% Internal Defense.",
                    main_only=True,
                    pct={"neiDefenceAddRate": 0.12},
                    tags=["tay_tuy_bat_hoai"],
                ),
            ],
        },
        # 6. Vo Dang Noi Dan Tam Phap (T2 rou)
        {
            "id": "vo_dang_noi_dan_tam_phap",
            "manualCategory": "heart_method",
            "nameVi": "Thiếu Dương Nội Đan",
            "nameEn": "Wudang Inner Elixir",
            "sourceGame": "XiaYiZhanJiangHu1 Wudang T2 Port v3.4",
            "sectId": "sect_vo_dang",
            "tier": 2,
            "primaryPianxiang": "rou",
            "chuThienPerSec": 0.70,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("vdnd_root", "Nội Đan Khởi Tức", "Inner Elixir Breath", is_root=True, flat={"neiLi": 2, "shenFa": 2, "maxHp": 40, "maxMp": 35, "flatHpRegenPerTick": 5, "flatMpRegenPerTick": 7}, px={"rou": 4}, x=260, y=40),
                make_node("vdnd_dieu_tuc", "Điều Tức Quy Nguyên", "Breath Regulation", prereqs=["vdnd_root"], cost=75, flat={"neiLi": 3, "maxMp": 40}, px={"rou": 3}, x=140, y=155),
                make_node("vdnd_linh_bo", "Thanh Hư Bộ Pháp", "Clear Void Footwork", prereqs=["vdnd_root"], cost=75, flat={"shenFa": 3, "jingJue": 2, "maxHp": 35}, px={"rou": 3}, x=380, y=155),
                make_node("vdnd_tu_khi", "Đan Điền Tụ Khí", "Dantian Gathering", prereqs=["vdnd_dieu_tuc", "vdnd_linh_bo"], cost=110, flat={"neiLi": 3, "shenFa": 3, "maxMp": 45}, px={"rou": 4}, x=260, y=260),
                make_node("vdnd_psv_noi_dan", "Nội Đan Điều Tức", "Inner Elixir Circulation", prereqs=["vdnd_dieu_tuc", "vdnd_tu_khi"], cost=150, passive_id="passive_vd_noi_dan_dieu_tuc", x=165, y=380),
                make_node("vdnd_psv_thanh_hu", "Thanh Hư Linh Bộ", "Pure Void Nimble Step", prereqs=["vdnd_linh_bo", "vdnd_tu_khi"], cost=150, passive_id="passive_vd_thanh_hu_linh_bo", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_vd_noi_dan_dieu_tuc",
                    "Nội Đan Điều Tức",
                    "Inner Elixir Circulation",
                    "Giảm 15% hao Nội Lực chiêu thức; mỗi nhịp 2 giây hồi 2.5% Nội Lực tối đa và 1.5% Khí Huyết tối đa.",
                    "-15% Skill MP cost; every 2s restores 2.5% Max MP and 1.5% Max HP.",
                    pct={"mpCostReductionRate": 0.15, "regenMpTurnPct": 0.025, "regenHpTurnPct": 0.015},
                    tags=["noi_dan_dieu_tuc"],
                ),
                make_passive(
                    "passive_vd_thanh_hu_linh_bo",
                    "Thanh Hư Linh Bộ",
                    "Pure Void Nimble Step",
                    "Khi thi triển Thân Pháp hoặc Né Tránh thành công, trong 4 giây tăng 15% Tốc Độ Đánh, 12% Tốc Độ Di Chuyển và hồi ngay 5% Nội Lực tối đa (hồi 4 giây).",
                    "Casting Agile Step or Dodging grants +15% Attack Speed and +12% Move Speed for 4s, plus instant +5% Max MP (4s ICD).",
                    tags=["thanh_hu_linh_bo"],
                ),
            ],
        },
        # 7. Vo Dang Cuu Duong Cong (T3 yang)
        {
            "id": "vo_dang_cuu_duong_cong",
            "manualCategory": "heart_method",
            "nameVi": "Võ Đang Cửu Dương",
            "nameEn": "Wudang Nine Yang Art",
            "sourceGame": "XiaYiZhanJiangHu1 Wudang T3 Port v3.4",
            "sectId": "sect_vo_dang",
            "tier": 3,
            "primaryPianxiang": "yang",
            "chuThienPerSec": 1.00,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("vdcd_root", "Sơ Dương Khởi Mạch", "Early Yang Meridian", is_root=True, flat={"neiLi": 3, "zhiJue": 3, "maxHp": 60, "maxMp": 50, "flatHpRegenPerTick": 8, "flatMpRegenPerTick": 10}, px={"yang": 6}, x=260, y=40),
                make_node("vdcd_tang_cham", "Miên Lý Tàng Kình", "Needle Within Cotton", prereqs=["vdcd_root"], cost=110, flat={"zhiJue": 4, "neiLi": 3, "maxMp": 45}, px={"yang": 4}, x=140, y=155),
                make_node("vdcd_ho_khi", "Chân Dương Hộ Mạch", "True Yang Guard", prereqs=["vdcd_root"], cost=110, flat={"genGu": 4, "jingJue": 3, "maxHp": 70}, px={"yang": 4}, x=380, y=155),
                make_node("vdcd_duong_tam", "Cửu Dương Hợp Nhất", "Nine Yang Unity", prereqs=["vdcd_tang_cham", "vdcd_ho_khi"], cost=155, flat={"neiLi": 4, "zhiJue": 4, "maxMp": 60}, px={"yang": 6}, x=260, y=260),
                make_node("vdcd_psv_mien_ly", "Miên Lý Tàng Châm", "Needle in Cotton", prereqs=["vdcd_tang_cham", "vdcd_duong_tam"], cost=210, passive_id="passive_vd_mien_ly_tang_cham", x=165, y=380),
                make_node("vdcd_psv_so_duong", "Sơ Dương Hộ Khí", "First Yang Qi Ward", prereqs=["vdcd_ho_khi", "vdcd_duong_tam"], cost=210, passive_id="passive_vd_so_duong_ho_khi", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_vd_mien_ly_tang_cham",
                    "Miên Lý Tàng Châm",
                    "Needle in Cotton",
                    "Võ Kỹ bỏ qua 10% phòng ngự địch và tăng tối đa 15% sát thương tỷ lệ thuận theo phần trăm Nội Lực hiện tại.",
                    "Auto ignores 10% defense and gains up to +15% damage scaled by current MP/Max MP ratio.",
                    pct={"armorPenRate": 0.10},
                    tags=["mien_ly_tang_cham"],
                ),
                make_passive(
                    "passive_vd_so_duong_ho_khi",
                    "Sơ Dương Hộ Khí",
                    "First Yang Qi Ward",
                    "Khi trúng đòn hoặc Phản Kích thành công hồi 3.5% Nội Lực tối đa (hồi 1.5 giây) và tạo Hộ Thuẫn 8% Khí Huyết tối đa trong 4 giây (hồi 6 giây).",
                    "On hit taken or [Q] parry restores 3.5% Max MP (1.5s ICD) and grants an 8% Max HP Ward for 4s (6s ICD).",
                    tags=["so_duong_ho_khi"],
                ),
            ],
        },
        # 8. Vo Dang Thai Cuc Than Cong (T4 rou, NO EXCHANGE_PIANXIANG)
        {
            "id": "vo_dang_thai_cuc_than_cong",
            "manualCategory": "heart_method",
            "nameVi": "Thái Cực Thần Công",
            "nameEn": "Taiji Divine Art",
            "sourceGame": "XiaYiZhanJiangHu1 Wudang T4 Port v3.4",
            "sectId": "sect_vo_dang",
            "tier": 4,
            "primaryPianxiang": "rou",
            "chuThienPerSec": 1.45,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("vdtc_root", "Thái Cực Viên Chuyển", "Taiji Revolving Qi", is_root=True, flat={"shenFa": 4, "neiLi": 4, "jingJue": 4, "maxHp": 100, "maxMp": 65, "flatHpRegenPerTick": 11, "flatMpRegenPerTick": 15}, px={"rou": 8}, x=260, y=40),
                make_node("vdtc_suc_the", "Dĩ Tĩnh Chế Động", "Stillness Over Motion", prereqs=["vdtc_root"], cost=165, flat={"shenFa": 5, "jingJue": 4, "maxHp": 95}, px={"rou": 6}, x=140, y=155),
                make_node("vdtc_hu_thuc", "Hư Thực Tương Sinh", "Void and Solid Cycle", prereqs=["vdtc_root"], cost=165, flat={"neiLi": 5, "zhiJue": 4, "maxMp": 75}, px={"rou": 6}, x=380, y=155),
                make_node("vdtc_ta_luc", "Tứ Lượng Bạt Thiên Cân", "Four Ounces Deflect a Thousand", prereqs=["vdtc_suc_the", "vdtc_hu_thuc"], cost=230, flat={"shenFa": 5, "neiLi": 5, "blockRating": 12}, px={"rou": 8}, x=260, y=260),
                make_node("vdtc_psv_suc_the", "Thái Cực Súc Thế", "Taiji Gathering Momentum", prereqs=["vdtc_suc_the", "vdtc_ta_luc"], cost=300, passive_id="passive_vd_thai_cuc_suc_the", x=165, y=380),
                make_node("vdtc_psv_tinh_cong", "Tĩnh Công Hư Thực", "Stillness Counter Mastery", prereqs=["vdtc_hu_thuc", "vdtc_ta_luc"], cost=300, passive_id="passive_vd_tinh_cong_hu_thuc", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_vd_thai_cuc_suc_the",
                    "Thái Cực Súc Thế",
                    "Taiji Gathering Momentum",
                    "Trong chiến đấu mỗi 1.5 giây không xuất chiêu tích 1 tầng (tối đa 3 tầng); Phản Kích hoặc Né Tránh lập tức đủ 3 tầng. Đòn Võ Kỹ trúng kế tiếp tăng 18% sát thương mỗi tầng trên toàn bộ mục tiêu của lần đánh, đánh trượt không tiêu hao.",
                    "Every 1.5s in combat without attacking grants +1 stack (max 3); [Q] or Dodge instantly grants 3 stacks. Next landed Auto deals +18% damage per stack across all targets of that cast; misses do not consume.",
                    tags=["thai_cuc_suc_the", "suc_the_3_stacks"],
                ),
                make_passive(
                    "passive_vd_tinh_cong_hu_thuc",
                    "Tĩnh Công Hư Thực",
                    "Stillness Counter Mastery",
                    "Tăng 15% tỷ lệ tự động Phản Kích (95% Nội Công) khi bị đánh trúng (hồi 1.5 giây, không kích khi địch trượt); mọi đòn tự Phản Kích và phản đòn [Q] chắc chắn Bạo Kích từ 1.5 lần trở lên và hồi 5% Nội Lực tối đa.",
                    "+15% automatic Counter rate (95% Internal power) on hit taken (1.5s ICD, never on enemy miss); all auto Counters and [Q] ripostes guarantee Crit >= 1.5x and restore 5% Max MP.",
                    pct={"counterRate": 0.15},
                    tags=["tinh_cong_hu_thuc", "stillness_counter_crit"],
                ),
            ],
        },
        # 9. Vo Dang Thuan Duong Vo Cuc (T5 yang, NO EXCHANGE_PIANXIANG)
        {
            "id": "vo_dang_thuan_duong_vo_cuc",
            "manualCategory": "heart_method",
            "nameVi": "Thuần Dương Vô Cực",
            "nameEn": "Pure Yang Limitless Art",
            "sourceGame": "XiaYiZhanJiangHu1 Wudang T5 Port v3.4",
            "sectId": "sect_vo_dang",
            "tier": 5,
            "primaryPianxiang": "yang",
            "chuThienPerSec": 1.80,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("vdtd_root", "Thuần Dương Tổng Quyết", "Pure Yang Foundation", is_root=True, flat={"neiLi": 6, "genGu": 5, "zhiJue": 5, "maxHp": 135, "maxMp": 85, "flatHpRegenPerTick": 14, "flatMpRegenPerTick": 20}, px={"yang": 10}, x=260, y=40),
                make_node("vdtd_chan_khi", "Tiên Thiên Thuần Dương", "Innate Pure Yang", prereqs=["vdtd_root"], cost=230, flat={"neiLi": 6, "maxMp": 85}, px={"yang": 8}, x=115, y=155),
                make_node("vdtd_tu_tieu", "Tử Tiêu Kiếm Khí", "Purple Empyrean Aura", prereqs=["vdtd_root"], cost=230, flat={"zhiJue": 6, "jingJue": 5, "maxHp": 100}, px={"yang": 8}, x=260, y=155),
                make_node("vdtd_vo_cuc", "Vô Cực Quy Chân", "Limitless Truth", prereqs=["vdtd_root"], cost=230, flat={"genGu": 6, "shenFa": 5, "maxMp": 75}, px={"yang": 8}, x=405, y=155),
                make_node("vdtd_psv_chan_khi", "Thuần Dương Chân Khí", "Pure Yang True Qi", prereqs=["vdtd_chan_khi"], cost=340, passive_id="passive_vd_thuan_duong_chan_khi", x=115, y=315),
                make_node("vdtd_psv_tu_tieu", "Tử Tiêu Tiễn Xạ", "Purple Empyrean Splash", prereqs=["vdtd_tu_tieu"], cost=340, passive_id="passive_vd_tu_tieu_tien_xa", x=260, y=315),
                make_node("vdtd_psv_hau_ky", "Hậu Kỳ Vô Cực", "Limitless Culmination (Main)", prereqs=["vdtd_chan_khi", "vdtd_tu_tieu", "vdtd_vo_cuc"], cost=420, passive_id="passive_vd_hau_ky_vo_cuc", x=405, y=315),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_vd_thuan_duong_chan_khi",
                    "Thuần Dương Chân Khí",
                    "Pure Yang True Qi",
                    "Mỗi nhịp 2 giây hồi 3% Khí Huyết tối đa và 3.5% Nội Lực tối đa; tăng 16% sát thương Dương và Nhu; giảm 20% sát thương Âm và Độc; miễn nhiễm giảm Tốc Độ Đánh do Hàn và Độc.",
                    "Every 2s restores 3% Max HP & 3.5% Max MP; +16% Yang/Rou damage; -20% Yin/Poison damage taken; immune to Cold/Poison Attack Speed slow.",
                    pct={"regenHpTurnPct": 0.03, "regenMpTurnPct": 0.035},
                    tags=["thuan_duong_chan_khi", "cold_poison_slow_immune"],
                ),
                make_passive(
                    "passive_vd_tu_tieu_tien_xa",
                    "Tử Tiêu Tiễn Xạ",
                    "Purple Empyrean Splash",
                    "Mọi đòn Võ Kỹ trúng đích lan tỏa 35% Chân Khí Thuần Dương trong phạm vi 95px quanh mục tiêu và tăng 10% Xuyên Giáp.",
                    "Every landed Auto splashes 35% Pure Yang Qi within 95px of target and grants +10% Armor Penetration.",
                    pct={"armorPenRate": 0.10},
                    tags=["tu_tieu_tien_xa"],
                ),
                make_passive(
                    "passive_vd_hau_ky_vo_cuc",
                    "Hậu Kỳ Vô Cực",
                    "Limitless Culmination",
                    "Chỉ kích hoạt khi vận hành làm Chủ Tâm Pháp: phản 20% sát thương trực tiếp và tăng dần tuyến tính theo số vòng Chu Thiên thuần khiết tích từ tông môn (tối đa 90 vòng) tới +18% Tốc Độ Đánh cùng -20% hao Nội Lực Võ Kỹ.",
                    "Main Heart Method only: reflects 20% direct hit damage and scales linearly with clean Perfect Chu Thien cycles earned from sect cultivation (up to 90 cycles) for up to +18% Attack Speed and -20% Auto MP cost.",
                    main_only=True,
                    tags=["hau_ky_vo_cuc", "thorns_reflect_20pct", "pure_chu_thien_scaling"],
                ),
            ],
        },
        # 10. Giang Ho Thai Huyen Kinh (T5 Tran Giang Ho, gang)
        {
            "id": "giang_ho_thai_huyen_than_cong",
            "manualCategory": "heart_method",
            "nameVi": "Thái Huyền Kinh",
            "nameEn": "Taixuan Sutra",
            "sourceGame": "HiepKhachHanh T5 Tran Giang Ho v3.4",
            "sectId": None,
            "tier": 5,
            "primaryPianxiang": "gang",
            "chuThienPerSec": 1.85,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghth_root", "Hiệp Khách Thạch Bích", "Hero Island Stele", is_root=True, flat={"tiLi": 6, "shenFa": 5, "neiLi": 6, "maxHp": 150, "maxMp": 85, "flatHpRegenPerTick": 18, "flatMpRegenPerTick": 18}, px={"gang": 10}, x=260, y=40),
                make_node("ghth_thap_bo", "Thập Bộ Lưu Hành", "Ten Paces Stride", prereqs=["ghth_root"], cost=235, flat={"shenFa": 6, "tiLi": 5, "maxMp": 70}, px={"gang": 8}, x=115, y=155),
                make_node("ghth_ngo_cau", "Ngô Câu Tích Tuyết", "Wu Hook Frost Edge", prereqs=["ghth_root"], cost=235, flat={"tiLi": 6, "zhiJue": 5, "maxHp": 130}, px={"gang": 8}, x=260, y=155),
                make_node("ghth_bach_thu", "Bạch Thủ Vô Quái", "White-Haired Mastery", prereqs=["ghth_root"], cost=235, flat={"genGu": 6, "neiLi": 6, "maxHp": 120, "maxMp": 80}, px={"gang": 8}, x=405, y=155),
                make_node("ghth_psv_thap_bo", "Thập Bộ Nhất Sát", "Ten Paces One Strike", prereqs=["ghth_thap_bo"], cost=350, passive_id="passive_gh_thap_bo_nhat_sat", x=115, y=315),
                make_node("ghth_psv_ngo_cau", "Ngô Câu Sương Tuyết", "Wu Hook Frost Snow", prereqs=["ghth_ngo_cau"], cost=350, passive_id="passive_gh_ngo_cau_suong_tuyet", x=260, y=315),
                make_node("ghth_psv_bach_thu", "Bạch Thủ Thái Huyền", "White-Haired Taixuan (Main)", prereqs=["ghth_thap_bo", "ghth_ngo_cau", "ghth_bach_thu"], cost=430, passive_id="passive_gh_bach_thu_thai_huyen", x=405, y=315),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_thap_bo_nhat_sat",
                    "Thập Bộ Nhất Sát",
                    "Ten Paces One Strike",
                    "Tăng 15% Tốc Độ Đánh và giảm 20% hao Nội Lực chiêu thức; khi hạ địch hoặc tự kích hoạt mỗi 10 giây trong chiến đấu lập tức hồi Thân Pháp, hồi 20% Nội Lực tối đa cùng 10% Khí Huyết tối đa và tăng 20% Tốc Độ Đánh trong 5 giây.",
                    "+15% Attack Speed and -20% Skill MP cost; on kill or automatically every 10s in combat resets Agile Step CD, restores 20% Max MP + 10% Max HP, and grants +20% Attack Speed for 5s.",
                    pct={"attackSpeedPct": 0.15, "mpCostReductionRate": 0.20},
                    tags=["thap_bo_nhat_sat"],
                ),
                make_passive(
                    "passive_gh_ngo_cau_suong_tuyet",
                    "Ngô Câu Sương Tuyết",
                    "Wu Hook Frost Snow",
                    "Võ Kỹ tăng 16% tổng sát thương, tăng 15% Xuyên Giáp và mỗi đòn trúng đích bùng nổ 28% khí kình Thái Huyền diện rộng 110px.",
                    "Auto gains +16% total damage, +15% Armor Penetration, and emits a 28% AoE Taixuan Qi burst within 110px on hit.",
                    pct={"allDamageBonusPct": 0.16, "armorPenRate": 0.15},
                    tags=["ngo_cau_suong_tuyet"],
                ),
                make_passive(
                    "passive_gh_bach_thu_thai_huyen",
                    "Bạch Thủ Thái Huyền",
                    "White-Haired Taixuan",
                    "Chỉ kích hoạt khi vận hành làm Chủ Tâm Pháp: mỗi nhịp 2 giây hồi 3.5% Nội Lực tối đa và 2.5% Khí Huyết tối đa; giảm 18% sát thương nhận vào; mở trần Tốc Độ Đánh tới 200%; tăng 15% Liên Kích và giảm hồi Liên Kích còn 0.75 giây; tay không hoặc Quyền nhận Uy Lực thần binh cùng cảnh giới, cầm binh khí tăng 20% Sát Thương Bạo Kích.",
                    "Main Heart Method only: every 2s restores 3.5% Max MP & 2.5% Max HP; -18% damage taken; raises max AS cap to 200%; +15% Multi-Hit rate and halves Multi-Hit ICD to 0.75s; unarmed/fist gains same-realm divine Weapon Wei Li while armed weapons gain +20% Crit Damage.",
                    main_only=True,
                    pct={"regenMpTurnPct": 0.035, "regenHpTurnPct": 0.025, "damageTakenReductionPct": 0.18, "multiHitRate": 0.15},
                    tags=["bach_thu_thai_huyen", "attack_speed_cap_200", "multihit_icd_half"],
                ),
            ],
        },
        # 11. Giang Ho Van Doc Chan Kinh (T3 du)
        {
            "id": "giang_ho_van_doc_chan_kinh",
            "manualCategory": "heart_method",
            "nameVi": "Vạn Độc Chân Kinh",
            "nameEn": "Myriad Venom True Classic",
            "sourceGame": "XiaYiZhanJiangHu1 Giang Ho T3 Port v3.4",
            "sectId": None,
            "tier": 3,
            "primaryPianxiang": "du",
            "chuThienPerSec": 1.00,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghvd_root", "Vạn Độc Khởi Nguyên", "Venom Origin", is_root=True, flat={"zhiJue": 3, "neiLi": 3, "maxHp": 65, "maxMp": 45, "flatHpRegenPerTick": 9, "flatMpRegenPerTick": 8}, px={"du": 6}, x=260, y=40),
                make_node("ghvd_thuc_cot", "Thực Cốt Dẫn Độc", "Bone-Corroding Toxin", prereqs=["ghvd_root"], cost=110, flat={"zhiJue": 4, "shenFa": 3, "maxMp": 45}, px={"du": 4}, x=140, y=155),
                make_node("ghvd_bat_xam", "Dĩ Độc Công Độc", "Venom Immunity", prereqs=["ghvd_root"], cost=110, flat={"genGu": 4, "jingJue": 3, "maxHp": 75}, px={"du": 4}, x=380, y=155),
                make_node("ghvd_doc_mach", "Độc Mạch Lưu Chuyển", "Venom Meridian Flow", prereqs=["ghvd_thuc_cot", "ghvd_bat_xam"], cost=155, flat={"zhiJue": 4, "neiLi": 4, "maxMp": 55}, px={"du": 6}, x=260, y=260),
                make_node("ghvd_psv_thuc_cot", "Vạn Độc Thực Cốt", "Myriad Venom Bone Rot", prereqs=["ghvd_thuc_cot", "ghvd_doc_mach"], cost=210, passive_id="passive_gh_van_doc_thuc_cot", x=165, y=380),
                make_node("ghvd_psv_bach_doc", "Bách Độc Bất Xâm", "Impervious to All Venoms", prereqs=["ghvd_bat_xam", "ghvd_doc_mach"], cost=210, passive_id="passive_gh_bach_doc_bat_xam", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_van_doc_thuc_cot",
                    "Vạn Độc Thực Cốt",
                    "Myriad Venom Bone Rot",
                    "Võ Kỹ tích 1 tầng Độc trong 5 giây (tối đa 6 tầng): mỗi giây gây max(12, 14% Nội Công) × tầng sát thương Độc, giảm 3% Tốc Độ Đánh địch mỗi tầng (tối đa 18%) và tăng 4% sát thương địch nhận từ người chơi mỗi tầng (tối đa 24%).",
                    "Auto applies 1 Poison stack for 5s (max 6): deals max(12, 14% Internal Power) × stacks Poison DoT per sec, -3% target Attack Speed per stack (-18% max), and +4% damage taken from player per stack (+24% max).",
                    tags=["van_doc_thuc_cot"],
                ),
                make_passive(
                    "passive_gh_bach_doc_bat_xam",
                    "Bách Độc Bất Xâm",
                    "Impervious to All Venoms",
                    "Giảm 30% sát thương Độc nhận vào (gồm cả Độc Vụ và vùng độc); đánh trúng mục tiêu có từ 3 tầng Độc Vạn Độc (Vạn Độc Thực Cốt) trở lên hồi 2% Nội Lực tối đa và 1.5% Khí Huyết tối đa (hồi 1 giây).",
                    "-30% Poison damage taken (including poison mist/zones); hitting a target with >= 3 Van Doc Poison stacks restores 2% Max MP and 1.5% Max HP (1.0s ICD).",
                    tags=["bach_doc_bat_xam"],
                ),
            ],
        },
        # 12. Giang Ho Huyen Am Tam Phap (T3 yin, Thuong Hoi 320 Bac)
        {
            "id": "giang_ho_huyen_am_tam_phap",
            "manualCategory": "heart_method",
            "nameVi": "Huyền Âm Tâm Pháp",
            "nameEn": "Profound Yin Heart Method",
            "sourceGame": "HiepKhachHanh Giang Ho T3 Yin v3.4",
            "sectId": None,
            "tier": 3,
            "primaryPianxiang": "yin",
            "chuThienPerSec": 1.00,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghha_root", "Huyền Âm Khởi Mạch", "Profound Yin Root", is_root=True, flat={"neiLi": 4, "jingJue": 3, "maxMp": 55, "maxHp": 55, "flatHpRegenPerTick": 6, "flatMpRegenPerTick": 11}, px={"yin": 6}, x=260, y=40),
                make_node("ghha_han_bang", "Huyền Băng Ngưng Khí", "Mystic Ice Condense", prereqs=["ghha_root"], cost=110, flat={"jingJue": 4, "shenFa": 3, "maxMp": 45}, px={"yin": 4}, x=140, y=155),
                make_node("ghha_nhiep_khi", "Âm Mạch Nhiếp Khí", "Yin Qi Siphon", prereqs=["ghha_root"], cost=110, flat={"neiLi": 4, "zhiJue": 3, "maxMp": 55}, px={"yin": 4}, x=380, y=155),
                make_node("ghha_han_tuy", "Hàn Tủy Thông Tâm", "Frost Marrow Focus", prereqs=["ghha_han_bang", "ghha_nhiep_khi"], cost=155, flat={"neiLi": 4, "jingJue": 4, "maxMp": 65}, px={"yin": 6}, x=260, y=260),
                make_node("ghha_psv_huyen_bang", "Huyền Băng Hàn Khí", "Profound Ice Chill", prereqs=["ghha_han_bang", "ghha_han_tuy"], cost=210, passive_id="passive_gh_huyen_bang_han_khi", x=165, y=380),
                make_node("ghha_psv_nhiep_khi", "Huyền Âm Nhiếp Khí", "Profound Yin Absorption", prereqs=["ghha_nhiep_khi", "ghha_han_tuy"], cost=210, passive_id="passive_gh_huyen_am_nhiep_khi", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_huyen_bang_han_khi",
                    "Huyền Băng Hàn Khí",
                    "Profound Ice Chill",
                    "Võ Kỹ gây hiệu ứng Hàn 3 giây làm giảm 22% Tốc Độ Di Chuyển và 12% Tốc Độ Đánh của mục tiêu; đánh trúng mục tiêu bị làm chậm tăng 12% Tỷ Lệ Bạo Kích.",
                    "Auto applies Chill for 3s (-22% Move Speed and -12% Attack Speed); hitting slowed targets grants +12% Crit Rate.",
                    tags=["huyen_bang_han_khi"],
                ),
                make_passive(
                    "passive_gh_huyen_am_nhiep_khi",
                    "Huyền Âm Nhiếp Khí",
                    "Profound Yin Absorption",
                    "Giảm 18% hao Nội Lực chiêu thức; Võ Kỹ tích tối đa 4 tầng trong 5 giây tăng 4% Nội Công mỗi tầng; khi Bạo Kích hồi 2.5% Nội Lực tối đa (hồi 1.2 giây).",
                    "-18% Skill MP cost; Auto stacks up to 4x for 5s (+4% Internal Power per stack); Crits restore 2.5% Max MP (1.2s ICD).",
                    pct={"mpCostReductionRate": 0.18},
                    tags=["huyen_am_nhiep_khi"],
                ),
            ],
        },
        # 13. Giang Ho Thien Nhan Quyet (T3 rou, Thuong Hoi 300 Bac)
        {
            "id": "giang_ho_thien_nhan_quyet",
            "manualCategory": "heart_method",
            "nameVi": "Thiên Nhận Quyết",
            "nameEn": "Thousand Blades Formula",
            "sourceGame": "HiepKhachHanh Giang Ho T3 Rou v3.4",
            "sectId": None,
            "tier": 3,
            "primaryPianxiang": "rou",
            "chuThienPerSec": 1.00,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghtn_root", "Thiên Nhận Khởi Thế", "Thousand Blades Stance", is_root=True, flat={"shenFa": 4, "zhiJue": 3, "maxHp": 60, "maxMp": 45, "flatHpRegenPerTick": 9, "flatMpRegenPerTick": 7}, px={"rou": 6}, x=260, y=40),
                make_node("ghtn_lien_phong", "Liên Phong Truy Ảnh", "Chained Edge Pursuit", prereqs=["ghtn_root"], cost=110, flat={"shenFa": 4, "tiLi": 3, "maxHp": 55}, px={"rou": 4}, x=140, y=155),
                make_node("ghtn_luu_anh", "Tật Ảnh Như Phong", "Gale Shadow Step", prereqs=["ghtn_root"], cost=110, flat={"shenFa": 4, "jingJue": 3, "maxMp": 45}, px={"rou": 4}, x=380, y=155),
                make_node("ghtn_thien_phong", "Nhận Khí Liên Hoàn", "Blade Momentum Cycle", prereqs=["ghtn_lien_phong", "ghtn_luu_anh"], cost=155, flat={"shenFa": 5, "zhiJue": 4, "maxMp": 50}, px={"rou": 6}, x=260, y=260),
                make_node("ghtn_psv_lien_phong", "Thiên Nhận Liên Phong", "Thousand Blades Combo", prereqs=["ghtn_lien_phong", "ghtn_thien_phong"], cost=210, passive_id="passive_gh_thien_nhan_lien_phong", x=165, y=380),
                make_node("ghtn_psv_tat_phong", "Tật Phong Lưu Ảnh", "Gale Afterimage", prereqs=["ghtn_luu_anh", "ghtn_thien_phong"], cost=210, passive_id="passive_gh_tat_phong_luu_anh", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_thien_nhan_lien_phong",
                    "Thiên Nhận Liên Phong",
                    "Thousand Blades Combo",
                    "Tăng 10% Tốc Độ Đánh; mỗi đòn Võ Kỹ trúng thứ 3 chắc chắn kích Liên Kích gấp 1.5 lần (theo hồi chiêu Liên Kích) và hồi 2% Nội Lực tối đa.",
                    "+10% Attack Speed; every 3rd landed Auto guarantees a 1.5x Multi-Hit (subject to Multi-Hit CD) and restores 2% Max MP.",
                    pct={"attackSpeedPct": 0.10},
                    tags=["thien_nhan_lien_phong"],
                ),
                make_passive(
                    "passive_gh_tat_phong_luu_anh",
                    "Tật Phong Lưu Ảnh",
                    "Gale Afterimage",
                    "Tăng 8% Né Tránh và 8% Tốc Độ Di Chuyển; khi Né Tránh hoặc thi triển Thân Pháp giảm 25% hao Nội Lực Võ Kỹ trong 4 giây.",
                    "+8% Dodge and +8% Move Speed; Dodging or casting Agile Step grants -25% Auto MP cost for 4s.",
                    pct={"dodgeRate": 0.08, "moveSpeedBonusPct": 0.08},
                    tags=["tat_phong_luu_anh"],
                ),
            ],
        },
        # 14. Giang Ho Than Chieu Cong (Quy Tuc Than Chieu Kinh, T4 yang)
        {
            "id": "giang_ho_than_chieu_cong",
            "manualCategory": "heart_method",
            "nameVi": "Quy Tức · Thần Chiếu Kinh",
            "nameEn": "Turtle Breath Divine Illumination",
            "sourceGame": "HiepKhachHanh Giang Ho T4 Yang v3.4",
            "sectId": None,
            "tier": 4,
            "primaryPianxiang": "yang",
            "chuThienPerSec": 1.40,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghtc_root", "Quy Tức Tĩnh Khí", "Turtle Breath Foundation", is_root=True, flat={"genGu": 4, "neiLi": 5, "maxHp": 105, "maxMp": 65, "flatHpRegenPerTick": 15, "flatMpRegenPerTick": 10}, px={"yang": 8}, x=260, y=40),
                make_node("ghtc_ho_the", "Thần Quang Hộ Mạch", "Divine Qi Guard", prereqs=["ghtc_root"], cost=160, flat={"neiLi": 5, "genGu": 4, "maxMp": 65}, px={"yang": 6}, x=140, y=155),
                make_node("ghtc_quy_tuc", "Quy Tức Dưỡng Mệnh", "Suspended Breath Vitality", prereqs=["ghtc_root"], cost=160, flat={"genGu": 5, "jingJue": 4, "maxHp": 115}, px={"yang": 6}, x=380, y=155),
                make_node("ghtc_than_chieu", "Thần Chiếu Phản Sinh", "Divine Illumination Revival", prereqs=["ghtc_ho_the", "ghtc_quy_tuc"], cost=225, flat={"genGu": 5, "neiLi": 5, "maxHp": 120, "maxMp": 70}, px={"yang": 8}, x=260, y=260),
                make_node("ghtc_psv_ho_the", "Thần Chiếu Hộ Thể", "Divine Illumination Shield", prereqs=["ghtc_ho_the", "ghtc_than_chieu"], cost=295, passive_id="passive_gh_than_chieu_ho_the", x=165, y=380),
                make_node("ghtc_psv_quy_tuc", "Quy Tức Phục Sinh", "Turtle Breath Resurrection", prereqs=["ghtc_quy_tuc", "ghtc_than_chieu"], cost=295, passive_id="passive_gh_quy_tuc_phuc_sinh", x=355, y=380),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_than_chieu_ho_the",
                    "Thần Chiếu Hộ Thể",
                    "Divine Illumination Shield",
                    "Khi Nội Lực từ 35% trở lên chuyển 20% sát thương nhận vào sang trừ Nội Lực, đồng thời tăng 15% hiệu quả hồi Khí Huyết và hồi Nội Lực.",
                    "While MP >= 35%, redirects 20% incoming damage to MP and increases HP/MP recovery effectiveness by +15%.",
                    pct={"healingEffectiveness": 0.15},
                    tags=["than_chieu_ho_the"],
                ),
                make_passive(
                    "passive_gh_quy_tuc_phuc_sinh",
                    "Quy Tức Phục Sinh",
                    "Turtle Breath Resurrection",
                    "Khi chịu đòn chí tử giữ lại 1 Khí Huyết, bất tử 1.5 giây, phát sóng chấn phạm vi 145px đẩy lùi kẻ địch 65px và hồi ngay 30% Khí Huyết tối đa cùng 35% Nội Lực tối đa (hồi 90 giây).",
                    "On lethal hit clamps HP to 1, grants 1.5s invulnerability, unleashes a 145px shockwave knocking enemies back 65px, and restores 30% Max HP + 35% Max MP (90s CD).",
                    tags=["quy_tuc_phuc_sinh"],
                ),
            ],
        },
        # 15. Giang Ho Bac Minh Than Cong (T5 Tran Giang Ho, yin, GHT1 10690)
        {
            "id": "giang_ho_bac_minh_than_cong",
            "manualCategory": "heart_method",
            "nameVi": "Bắc Minh Thần Công",
            "nameEn": "Beiming Divine Art",
            "sourceGame": "HiepKhachHanh T5 Tran Giang Ho v3.4 (GHT1 10690)",
            "sectId": None,
            "tier": 5,
            "primaryPianxiang": "yin",
            "chuThienPerSec": 1.85,
            "enablesExchangePianxiang": False,
            "nodes": [
                make_node("ghbm_root", "Bắc Minh Hữu Ngư", "Northern Abyss Leviathan", is_root=True, flat={"neiLi": 8, "zhiJue": 5, "genGu": 4, "maxHp": 120, "maxMp": 115, "flatHpRegenPerTick": 12, "flatMpRegenPerTick": 24}, px={"yin": 10}, x=260, y=40),
                make_node("ghbm_hap_khi", "Hấp Khí Quy Nguyên", "Qi Absorption Meridian", prereqs=["ghbm_root"], cost=235, flat={"neiLi": 7, "shenFa": 5, "maxMp": 95}, pct={"regenMpTurnPct": 0.008}, px={"yin": 8}, x=115, y=155),
                make_node("ghbm_di_than", "Di Thần Hoán Cốt", "Spirit Shift Resonance", prereqs=["ghbm_root"], cost=235, flat={"neiLi": 7, "tiLi": 5, "zhiJue": 5, "maxMp": 85}, px={"yin": 8}, x=260, y=155),
                make_node("ghbm_bach_xuyen", "Bách Xuyên Nạp Hải", "Hundred Rivers Reservoir", prereqs=["ghbm_root"], cost=235, flat={"genGu": 6, "neiLi": 6, "maxHp": 130, "maxMp": 110}, pct={"regenMpTurnPct": 0.008}, px={"yin": 8}, x=405, y=155),
                make_node("ghbm_psv_hap_khi", "Bắc Minh Hấp Khí", "Beiming Qi Absorption", prereqs=["ghbm_hap_khi"], cost=350, passive_id="passive_gh_bac_minh_hap_khi", x=115, y=315),
                make_node("ghbm_psv_di_than", "Di Thần Quy Hải", "Spirit Shift to the Sea", prereqs=["ghbm_di_than"], cost=350, passive_id="passive_gh_di_than_quy_hai", x=260, y=315),
                make_node("ghbm_psv_bach_xuyen", "Bách Xuyên Hội Hải", "Hundred Rivers Converge (Main)", prereqs=["ghbm_hap_khi", "ghbm_di_than", "ghbm_bach_xuyen"], cost=430, passive_id="passive_gh_bac_minh_bach_xuyen", x=405, y=315),
            ],
            "skills": [],
            "passives": [
                make_passive(
                    "passive_gh_bac_minh_hap_khi",
                    "Bắc Minh Hấp Khí",
                    "Beiming Qi Absorption",
                    "Mỗi đòn võ kỹ trúng đích (hồi 0.8 giây) hút nguyên khí hồi 3.5% Nội Lực tối đa (5% khi làm Chủ Tâm Pháp) và bùng phát xung chấn Âm Kình cộng thêm 10% sát thương chiêu thức.",
                    "On skill hit (0.8s ICD), absorbs qi restoring 3.5% Max MP (5% when Main Heart Method) and unleashes a bonus Yin inner resonance pulse for +10% of skill damage.",
                    pct={"regenMpTurnPct": 0.015},
                    tags=["bac_minh_hap_khi"],
                ),
                make_passive(
                    "passive_gh_di_than_quy_hai",
                    "Di Thần Quy Hải",
                    "Spirit Shift to the Sea",
                    "Nội lực càng sung mãn uy lực càng sâu: tăng tuyến tính sát thương Ngoại Công và Nội Công theo tỷ lệ Nội Lực hiện tại, tối đa +10% ở Ô Phụ hoặc +14% khi vận hành làm Chủ Tâm Pháp.",
                    "Higher qi deepens strike potency: scales outgoing External and Internal damage linearly with current MP ratio, up to +10% in Sub slot or +14% when Main Heart Method.",
                    tags=["di_than_quy_hai"],
                ),
                make_passive(
                    "passive_gh_bac_minh_bach_xuyen",
                    "Bách Xuyên Hội Hải",
                    "Hundred Rivers Converge",
                    "Chỉ kích hoạt khi vận hành làm Chủ Tâm Pháp: khi Nội Lực còn từ 25% trở lên, hóa giải 18% sát thương nhận vào thành tiêu hao Nội Lực (tối đa 6% Nội Lực tối đa mỗi đòn, hồi 0.6 giây); khi chịu trọng kích tự sinh Hộ Thuẫn Bắc Minh bằng 8% Khí Huyết tối đa (hồi 8 giây).",
                    "Main Heart Method only: while MP is at least 25%, absorbs 18% of incoming damage as MP cost (capped at 6% Max MP per hit, 0.6s ICD), and raises an 8% Max HP Beiming Ward on heavy hits (8s ICD).",
                    main_only=True,
                    pct={"regenMpTurnPct": 0.02},
                    tags=["bac_minh_bach_xuyen"],
                ),
            ],
        },
    ]


def build_martial_skill_manual(
    *,
    scroll_id: str,
    prefix: str,
    name_vi: str,
    name_en: str,
    sect_id: str | None,
    tier: int,
    pianxiang: str,
    weapon_type: str,
    stat_primary: str,
    stat_secondary: str,
    skill: dict[str, Any],
) -> dict[str, Any]:
    """Build a 4-node Bi Kip Vo Hoc manual (1 skill Lv 1..5 + small permanent stat/weapon nodes)."""
    root_id = f"{prefix}_root"
    skill_node_id = f"{prefix}_skill"
    left_id = f"{prefix}_tinh_luyen"
    right_id = f"{prefix}_van_kinh"
    cost_base = {1: 45, 2: 75, 3: 115, 4: 165, 5: 225}.get(tier, 90)
    wp_bonus = weapon_type if weapon_type != "any" else "shenFa"
    root_flat: dict[str, float] = {wp_bonus: 2, stat_primary: 1} if wp_bonus != stat_primary else {stat_primary: 2, stat_secondary: 1}
    left_flat: dict[str, float] = {wp_bonus: 3, stat_primary: 2} if wp_bonus != stat_primary else {stat_primary: 3, "maxHp": 25}
    right_flat: dict[str, float] = {stat_secondary: 2, "maxMp": 15}
    return {
        "id": scroll_id,
        "manualCategory": "martial_skill",
        "nameVi": name_vi,
        "nameEn": name_en,
        "sourceGame": "HiepKhachHanh Bi Kip Vo Hoc v3.4",
        "sectId": sect_id,
        "tier": tier,
        "primaryPianxiang": pianxiang,
        "chuThienPerSec": 0,
        "enablesExchangePianxiang": False,
        "nodes": [
            make_node(root_id, f"{name_vi} · Nhập Môn", f"{name_en} Entry", is_root=True, flat=root_flat, x=260, y=45),
            make_node(skill_node_id, f"{name_vi} · Chiêu Thức", f"{name_en} Form", prereqs=[root_id], cost=cost_base, skill_id=skill["id"], x=260, y=185),
            make_node(left_id, f"{name_vi} · Tinh Luyện", f"{name_en} Refinement", prereqs=[root_id], cost=int(cost_base * 0.8), flat=left_flat, x=125, y=315),
            make_node(right_id, f"{name_vi} · Vận Kình", f"{name_en} Force Control", prereqs=[skill_node_id], cost=int(cost_base * 0.9), flat=right_flat, x=395, y=315),
        ],
        "skills": [skill],
        "passives": [],
    }


def build_martial_skill_manuals() -> list[dict[str, Any]]:
    """Build all 27 Bi Kip Vo Hoc manuals (10 Thieu Lam + 7 Vo Dang + 10 Giang Ho)."""
    specs: list[dict[str, Any]] = [
        # --- Thieu Lam (10): Dao (3), Quyen (3), Con (3), Than Phap (1) ---
        dict(
            scroll_id="bk_tl_phuc_ma_dao", prefix="bktlpmd", name_vi="Phục Ma Đao Pháp", name_en="Demon Subduing Saber",
            sect_id="sect_thieu_lam", tier=2, pianxiang="gang", weapon_type="dao", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "tl_phuc_ma_dao", "Phục Ma Đao Pháp", "Demon Subduing Saber",
                "Quét kim đao rộng 145°, xuyên 10% giáp và gây Hàng Ma Thương giảm 25% hồi máu địch trong 4.0 giây.",
                "Sweeps a 145-deg golden saber arc with 10% Armor Pierce and inflicts -25% enemy healing for 4.0s.",
                slot_type="basic", skill_tier="vo", weapon_type="dao", pianxiang="gang",
                wei_li=96, mp_cost=7, cooldown_sec=0, mult=1.42, pierce=0.10,
                tags=["external", "melee", "arc", "shaolin", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="bk_tl_thien_truc_tuyet_dao", prefix="bktlttd", name_vi="Thiên Trúc Tuyệt Đao", name_en="Tianzhu Peerless Saber",
            sect_id="sect_thieu_lam", tier=3, pianxiang="yang", weapon_type="dao", stat_primary="tiLi", stat_secondary="zhiJue",
            skill=make_skill(
                "tl_thien_truc_tuyet_dao", "Thiên Trúc Tuyệt Đao", "Tianzhu Peerless Saber",
                "Chém cận chiến 75% kèm sóng đao lưỡi liềm vàng 35% xuyên thấu 3 mục tiêu xa tới 320px.",
                "Delivers a 75% melee cleave paired with a synchronous 35% Golden Crescent Wave piercing 3 targets up to 320px.",
                slot_type="basic", skill_tier="tuyet", weapon_type="dao", pianxiang="yang",
                wei_li=148, mp_cost=13, cooldown_sec=0, mult=1.86, pierce=0.14,
                tags=["external", "fire", "melee", "arc", "projectile", "shaolin", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="bk_tl_tam_gioi_quy_thien", prefix="bktltgqt", name_vi="Tam Giới Quy Thiền", name_en="Three Realms Return to Chan",
            sect_id="sect_thieu_lam", tier=5, pianxiang="yang", weapon_type="dao", stat_primary="tiLi", stat_secondary="neiLi",
            skill=make_skill(
                "tl_tam_gioi_quy_thien", "Tam Giới Quy Thiền", "Three Realms Return to Chan",
                "Trảm Phật hỏa xuyên 18% giáp kèm quạt 3 luồng đao hỏa 40°; mỗi 3 tầng Tam Giới Tịnh Viêm bùng nổ hỏa diện rộng và giải 1 buff địch.",
                "Ignites a Chan-flame cleave (18% Armor Pierce) and a 3-wave 40-deg flame fan; every 3rd stack detonates AoE fire and dispels 1 enemy buff.",
                slot_type="basic", skill_tier="tran", weapon_type="dao", pianxiang="yang",
                wei_li=226, mp_cost=22, cooldown_sec=0, mult=2.38, pierce=0.18,
                tags=["external", "fire", "melee", "arc", "projectile", "shaolin", "tier_tran"],
            ),
        ),
        dict(
            scroll_id="bk_tl_la_han_quyen", prefix="bktllhq", name_vi="La Hán Phục Hổ Quyền", name_en="Arhat Tiger-Taming Fist",
            sect_id="sect_thieu_lam", tier=2, pianxiang="gang", weapon_type="quyen", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "la_han_phuc_ho_quyen", "La Hán Phục Hổ Quyền", "Arhat Tiger-Taming Fist",
                "Liên quyền nhanh mạnh tăng +35% Phá Thế và tích Phục Hổ trong 3.0 giây (tối đa 3 tầng, mỗi tầng +3% tỷ lệ Liên Kích).",
                "Rapid fists dealing +35% Break Damage while stacking Tiger-Taming for 3.0s (max 3 stacks, +3% Multi-Hit rate each).",
                slot_type="basic", skill_tier="vo", weapon_type="quyen", pianxiang="gang",
                wei_li=92, mp_cost=6, cooldown_sec=0, mult=1.38, pierce=0.06,
                tags=["external", "melee", "combo_3_hit", "shaolin", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="bk_tl_dai_luc_kim_cang_chuong", prefix="bktldlkc", name_vi="Đại Lực Kim Cang Chưởng", name_en="Great Strength Vajra Palm",
            sect_id="sect_thieu_lam", tier=3, pianxiang="gang", weapon_type="quyen", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "dai_luc_kim_cang_chuong", "Đại Lực Kim Cang Chưởng", "Great Strength Vajra Palm",
                "Chưởng kình kim cang hình nón 160px xuyên 14% giáp, giảm 15% tốc đánh địch 2.5 giây và tạo 2.5% HP tối đa hộ thuẫn mỗi chiêu trúng (tối đa 12%).",
                "160px Vajra palm cone (14% Armor Pierce) inflicting -15% enemy Attack Speed for 2.5s and granting 2.5% MaxHP Ward per landed cast (up to 12%).",
                slot_type="basic", skill_tier="tuyet", weapon_type="quyen", pianxiang="gang",
                wei_li=146, mp_cost=14, cooldown_sec=0, mult=1.84, pierce=0.14,
                tags=["external", "melee", "arc", "shaolin", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="bk_tl_ban_nhuoc_chuong", prefix="bktlbnc", name_vi="La Hán Bàn Nhược Chưởng", name_en="Arhat Prajna Palm",
            sect_id="sect_thieu_lam", tier=5, pianxiang="yang", weapon_type="quyen", stat_primary="neiLi", stat_secondary="tiLi",
            skill=make_skill(
                "thieu_lam_ban_nhuoc_chuong", "La Hán Bàn Nhược Chưởng", "Arhat Prajna Palm",
                "Giáng Phật chưởng từ thiên không tầm 190px diện rộng 115px xuyên 20% giáp; khi chỉ đánh trúng duy nhất 1 mục tiêu tăng +20% sát thương cuối.",
                "Drops a Sky Buddha Palm at target (190px range, 115px AoE, 20% Armor Pierce); deals +20% focused final damage when hitting only 1 target.",
                slot_type="basic", skill_tier="tran", weapon_type="quyen", pianxiang="yang",
                wei_li=232, mp_cost=24, cooldown_sec=0, mult=2.42, pierce=0.20,
                tags=["internal", "ground_aoe", "armor_break", "shaolin", "tier_tran"],
            ),
        ),
        dict(
            scroll_id="bk_tl_vi_da_con", prefix="bktlvdc", name_vi="Vi Đà Tảo Đường Côn", name_en="Weituo Hall-Sweeping Staff",
            sect_id="sect_thieu_lam", tier=2, pianxiang="gang", weapon_type="con", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "vi_da_tao_duong", "Vi Đà Tảo Đường Côn", "Weituo Hall-Sweeping Staff",
                "Côn quét rộng 145° tầm 124px xuyên 12% giáp, tích Phá Giáp giảm 4% phòng thủ địch trong 4.0 giây (tối đa 4 tầng).",
                "145-deg bronze-gold staff sweep (124px reach, 12% Armor Pierce) stacking Armor Break (-4% enemy defense for 4.0s, max 4).",
                slot_type="basic", skill_tier="vo", weapon_type="con", pianxiang="gang",
                wei_li=98, mp_cost=7, cooldown_sec=0, mult=1.42, pierce=0.12,
                tags=["external", "melee", "arc", "shaolin", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="bk_tl_phong_ma_truong", prefix="bktlpmt", name_vi="Phong Ma Toàn Trượng", name_en="Frenzied Demon Whirling Staff",
            sect_id="sect_thieu_lam", tier=3, pianxiang="gang", weapon_type="con", stat_primary="tiLi", stat_secondary="zhiJue",
            skill=make_skill(
                "phong_ma_toan_truong", "Phong Ma Toàn Trượng", "Frenzied Demon Whirling Staff",
                "Xoay trượng 360° bán kính 126px quanh thân, đẩy lùi nhẹ 20px quái thường và giảm 15% sát thương địch gây ra trong 2.5 giây.",
                "360-deg cyclone staff sweep (126px) applying 20px light knockback on normal mobs and -15% enemy outgoing damage for 2.5s.",
                slot_type="basic", skill_tier="tuyet", weapon_type="con", pianxiang="gang",
                wei_li=150, mp_cost=14, cooldown_sec=0, mult=1.88, pierce=0.14,
                tags=["external", "melee", "spin_aoe", "armor_break", "shaolin", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="bk_tl_phuc_ma_thap_bat_con", prefix="bktlpm18", name_vi="Phục Ma Thập Bát Côn", name_en="Eighteen Demon-Subduing Staves",
            sect_id="sect_thieu_lam", tier=5, pianxiang="gang", weapon_type="con", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "thieu_lam_phuc_ma_thap_bat_con", "Phục Ma Thập Bát Côn", "Eighteen Demon-Subduing Staves",
                "Xoáy côn liên hoàn kèm đập mạnh xuyên 20% giáp và phá thế nặng, đồng thời hủy đạn địch phía trước trong 0.35 giây xuất chiêu.",
                "Rapid multi-hit staff vortex and slam (20% Armor Pierce, heavy Break Damage) that destroys hostile projectiles ahead during its 0.35s swing.",
                slot_type="basic", skill_tier="tran", weapon_type="con", pianxiang="gang",
                wei_li=228, mp_cost=23, cooldown_sec=0, mult=2.40, pierce=0.20,
                tags=["external", "self_aoe", "armor_break", "shaolin", "tier_tran"],
            ),
        ),
        dict(
            scroll_id="bk_tl_nhat_vi_do_giang", prefix="bktlnvdg", name_vi="Nhất Vĩ Độ Giang", name_en="Crossing River on a Reed",
            sect_id="sect_thieu_lam", tier=3, pianxiang="gang", weapon_type="any", stat_primary="shenFa", stat_secondary="genGu",
            skill=make_skill(
                "tl_nhat_vi_do_giang", "Nhất Vĩ Độ Giang", "Crossing River on a Reed",
                "Lướt xuyên theo hướng WASD kèm 0.28 giây vô địch; khi đáp đất chấn ngoại công 96px gây khựng 0.25 giây và tạo 8% HP tối đa hộ thuẫn trong 3.0 giây.",
                "Pass-through leap with 0.28s i-frames; landing slams a 96px External AoE with 0.25s stagger and grants an 8% MaxHP External Ward for 3.0s.",
                slot_type="agile", skill_tier="than", weapon_type="any", pianxiang="gang",
                wei_li=118, mp_cost=14, cooldown_sec=6.0, mult=1.36, pierce=0.05,
                tags=["external", "dash", "iframe", "shaolin", "tier_than"],
            ),
        ),
        # --- Vo Dang (7): Kiem (3), Quyen (3), Than Phap (1) ---
        dict(
            scroll_id="bk_vd_than_mon_thap_tam_kiem", prefix="bkvdsm13", name_vi="Nhiễu Nhu Chỉ Kiếm", name_en="Winding Soft-Finger Sword",
            sect_id="sect_vo_dang", tier=2, pianxiang="rou", weapon_type="kiem", stat_primary="zhiJue", stat_secondary="shenFa",
            skill=make_skill(
                "than_mon_thap_tam_kiem", "Nhiễu Nhu Chỉ Kiếm", "Winding Soft-Finger Sword",
                "Kiếm khí nhu nhuyễn uốn lượn như dải lụa rồi bật thẳng sắc bén tăng +8% tỷ lệ Bạo Kích, giảm 12% tốc đánh và 10% sát thương địch gây ra trong 3.0 giây.",
                "Flexible silk-steel sword wave that snaps razor-straight for +8% bonus Crit Rate while applying -12% enemy Attack Speed and -10% outgoing damage for 3.0s.",
                slot_type="basic", skill_tier="vo", weapon_type="kiem", pianxiang="rou",
                wei_li=96, mp_cost=7, cooldown_sec=0, mult=1.40, pierce=0.08,
                tags=["internal", "external", "melee", "arc", "wudang", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="bk_vd_chan_vo_that_tiet_kiem", prefix="bkvdcv7t", name_vi="Chân Võ Thất Tiệt Kiếm", name_en="Zhenwu Seven-Sever Sword",
            sect_id="sect_vo_dang", tier=4, pianxiang="yang", weapon_type="kiem", stat_primary="neiLi", stat_secondary="zhiJue",
            skill=make_skill(
                "vd_chan_vo_that_tiet_kiem", "Chân Võ Thất Tiệt Kiếm", "Zhenwu Seven-Sever Sword",
                "Triệu hồi 1 đến 7 Thiên Kiếm giáng từ không trung theo thế Bắc Đẩu Thất Tinh Đồ tỷ lệ với Nội Lực hiện tại (xuyên 12% giáp); đủ 7 kiếm kích hoạt Thất Tinh Liên Châu nổ cộng hưởng diện rộng.",
                "Summons 1 to 7 falling Sky Swords in the Big Dipper constellation scaled by current MP ratio (12% Armor Pierce); all 7 swords detonate a Seven-Star Resonance AoE burst.",
                slot_type="basic", skill_tier="tuyet", weapon_type="kiem", pianxiang="yang",
                wei_li=158, mp_cost=14, cooldown_sec=0, mult=1.92, pierce=0.12,
                tags=["internal", "ranged", "aoe", "wudang", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="bk_vd_thai_cuc_kiem", prefix="bkvdtck", name_vi="Thái Cực Kiếm Pháp", name_en="Taiji Swordplay",
            sect_id="sect_vo_dang", tier=5, pianxiang="rou", weapon_type="kiem", stat_primary="neiLi", stat_secondary="shenFa",
            skill=make_skill(
                "vo_dang_thai_cuc_kiem", "Thái Cực Kiếm Pháp", "Taiji Swordplay",
                "Phóng vòng Bát Quái Thái Cực lướt sát đất xoay tròn và khuếch trương xuyên quét toàn bộ kẻ địch, tăng +20% sát thương trước địch hệ Cương hoặc Tinh Anh/Thủ Lĩnh, dệt 3% HP tối đa Vân Thuẫn mỗi chiêu trúng (tối đa 15%); tự mở Phản Kích [Q] Vân Thủ Kiếm Cách.",
                "Launches a spinning ground-hugging Bagua Taiji ring that expands into a piercing cone wave dealing +20% damage vs Gang or Elite/Boss foes and weaving 3% MaxHP Cloud Ward per landed cast (cap 15%); unlocks intrinsic [Q] Counter-Parry.",
                slot_type="basic", skill_tier="tran", weapon_type="kiem", pianxiang="rou",
                wei_li=228, mp_cost=22, cooldown_sec=0, mult=2.36, pierce=0.18,
                tags=["internal", "projectile", "cone", "parry", "wudang", "tier_tran"],
                has_intrinsic_parry=True, parry_mp_cost=14,
            ),
        ),
        dict(
            scroll_id="bk_vd_mien_chuong", prefix="bkvdmc", name_vi="Võ Đang Miên Chưởng", name_en="Wudang Cotton Palm",
            sect_id="sect_vo_dang", tier=2, pianxiang="rou", weapon_type="quyen", stat_primary="neiLi", stat_secondary="genGu",
            skill=make_skill(
                "vo_dang_mien_chuong", "Võ Đang Miên Chưởng", "Wudang Cotton Palm",
                "Chưởng kình nhu hòa nội công xuyên 10% giáp và hồi 1.5% nội lực tối đa mỗi đòn trúng mục tiêu.",
                "Soft Internal palm cone with 10% Armor Pierce that restores 1.5% MaxMP on each landed hit.",
                slot_type="basic", skill_tier="vo", weapon_type="quyen", pianxiang="rou",
                wei_li=92, mp_cost=6, cooldown_sec=0, mult=1.38, pierce=0.10,
                tags=["internal", "melee", "arc", "wudang", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="bk_vd_bat_quai_du_than_chuong", prefix="bkvdbqdt", name_vi="Bát Quái Du Thân Chưởng", name_en="Bagua Wandering Body Palm",
            sect_id="sect_vo_dang", tier=3, pianxiang="yang", weapon_type="quyen", stat_primary="shenFa", stat_secondary="neiLi",
            skill=make_skill(
                "vd_bat_quai_du_than_chuong", "Bát Quái Du Thân Chưởng", "Bagua Wandering Body Palm",
                "Chưởng Bát Quái luân chuyển ấn Âm và Dương; cứ đòn trúng thứ 2 dung hợp bùng nổ Lưỡng Nghi Chấn (+45% lan tỏa) và hồi 2% HP tối đa.",
                "Alternates Yin and Yang marks; every 2nd landed hit fuses into a Liangyi AoE burst (+45% splash) and heals 2% MaxHP.",
                slot_type="basic", skill_tier="tuyet", weapon_type="quyen", pianxiang="yang",
                wei_li=146, mp_cost=13, cooldown_sec=0, mult=1.84, pierce=0.12,
                tags=["internal", "melee", "arc", "wudang", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="bk_vd_thai_cuc_quyen", prefix="bkvdtcq", name_vi="Thái Cực Quyền", name_en="Taiji Fist",
            sect_id="sect_vo_dang", tier=5, pianxiang="rou", weapon_type="quyen", stat_primary="neiLi", stat_secondary="genGu",
            skill=make_skill(
                "vo_dang_thai_cuc_quyen", "Thái Cực Quyền", "Taiji Fist",
                "Nhịp đầu tụ vòng xoáy Thái Cực thủy mặc tại điểm mục tiêu hút chậm kẻ địch, nhịp sau bộc phát kình lực đẩy lùi địch thường, giảm 20% tốc chạy và 15% tốc đánh 2.5 giây, tăng tối đa +18% sát thương theo tỷ lệ HP hiện tại; tự mở Phản Kích [Q] Lưỡng Nghi Hóa Kình 3 nhịp.",
                "Gathers foes into a target-anchored sumi-e Taiji vortex before erupting with a radial push-burst, applying -20% Move Speed and -15% Attack Speed (2.5s) and up to +18% damage scaled by current HP ratio; unlocks intrinsic [Q] 3-pulse Counter.",
                slot_type="basic", skill_tier="tran", weapon_type="quyen", pianxiang="rou",
                wei_li=224, mp_cost=21, cooldown_sec=0, mult=2.34, pierce=0.18,
                tags=["internal", "aoe", "vortex", "parry", "wudang", "tier_tran"],
                has_intrinsic_parry=True, parry_mp_cost=14,
            ),
        ),
        dict(
            scroll_id="bk_vd_the_van_tung", prefix="bkvdvt", name_vi="Thê Vân Tung", name_en="Cloud-Stepping Ascension",
            sect_id="sect_vo_dang", tier=3, pianxiang="rou", weapon_type="any", stat_primary="shenFa", stat_secondary="jingJue",
            skill=make_skill(
                "the_van_dap_khong", "Thê Vân Tung", "Cloud-Stepping Ascension",
                "2 tầng tích tụ (hồi 5.5 giây) kèm 0.28 giây vô địch; lướt xuyên gây sát thương nội công nhẹ và chậm 20% tốc chạy địch 2.5 giây; dùng tầng 2 trong 2.5 giây tăng +25% cự ly và giảm 50% nội lực.",
                "2 charges (5.5s recharge) with 0.28s i-frames; cloud glide deals light Internal damage and -20% Move Speed (2.5s); chaining charge 2 within 2.5s grants +25% distance and 50% MP cost.",
                slot_type="agile", skill_tier="than", weapon_type="any", pianxiang="rou",
                wei_li=114, mp_cost=11, cooldown_sec=5.5, mult=1.34, pierce=0.05,
                tags=["internal", "dash", "iframe", "wudang", "tier_than"],
            ),
        ),
        # --- Giang Ho (10): 4 Vo Auto + 4 Exclusive Tuyet/Tran Auto + 2 Than Phap ---
        dict(
            scroll_id="giang_ho_ngu_phong_kiem_quyet", prefix="ghnpkq", name_vi="Ngự Phong Kiếm Quyết", name_en="Wind-Riding Sword Formula",
            sect_id=None, tier=2, pianxiang="rou", weapon_type="kiem", stat_primary="shenFa", stat_secondary="zhiJue",
            skill=make_skill(
                "skill_gh_ngu_phong_kiem_quyet", "Ngự Phong Kiếm Quyết", "Wind-Riding Sword Formula",
                "Kiếm pháp mượn thế gió thanh thoát, tích tối đa 4 tầng trong 3.0 giây tăng +3% tốc đánh và +3% tốc chạy mỗi tầng.",
                "Agile wind-riding sword cuts stacking up to 4x for 3.0s, granting +3% Attack Speed and +3% Move Speed per stack.",
                slot_type="basic", skill_tier="vo", weapon_type="kiem", pianxiang="rou",
                wei_li=94, mp_cost=7, cooldown_sec=0, mult=1.40, pierce=0.08,
                tags=["external", "melee", "arc", "giang_ho", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="giang_ho_cuong_phong_dao_phap", prefix="ghcpdp", name_vi="Cuồng Phong Đao Pháp", name_en="Gale Blade Art",
            sect_id=None, tier=2, pianxiang="gang", weapon_type="dao", stat_primary="tiLi", stat_secondary="genGu",
            skill=make_skill(
                "skill_gh_cuong_phong_dao_phap", "Cuồng Phong Đao Pháp", "Gale Blade Art",
                "Đao thế cuồng bạo gây chảy máu nhẹ, tích tối đa 4 tầng trong 3.5 giây tăng +4% sát thương ngoại công mỗi tầng.",
                "Fierce gale saber flurries inflicting light Bleed and stacking up to 4x for 3.5s (+4% External Damage per stack).",
                slot_type="basic", skill_tier="vo", weapon_type="dao", pianxiang="gang",
                wei_li=98, mp_cost=8, cooldown_sec=0, mult=1.44, pierce=0.09,
                tags=["external", "melee", "arc", "giang_ho", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="giang_ho_huyen_am_tieu_phap", prefix="ghhatp", name_vi="Huyền Âm Tiêu Pháp", name_en="Profound Yin Flute Art",
            sect_id=None, tier=2, pianxiang="yin", weapon_type="amluat", stat_primary="neiLi", stat_secondary="jingJue",
            skill=make_skill(
                "skill_gh_huyen_am_tieu_phap", "Huyền Âm Tiêu Pháp", "Profound Yin Flute Art",
                "Sóng âm nội công tầm 240px lan tỏa diện rộng 72px khi trúng, xuyên 10% giáp và giảm 18% tốc chạy địch trong 2.5 giây.",
                "240px Internal sonic ripple splashing 72px AoE on hit with 10% Armor Pierce and -18% enemy Move Speed for 2.5s.",
                slot_type="basic", skill_tier="vo", weapon_type="amluat", pianxiang="yin",
                wei_li=94, mp_cost=7, cooldown_sec=0, mult=1.38, pierce=0.10,
                tags=["internal", "ranged", "projectile", "giang_ho", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="giang_ho_truy_hon_doc_tieu", prefix="ghthdt", name_vi="Truy Hồn Độc Tiêu", name_en="Soul-Chasing Venom Dart",
            sect_id=None, tier=2, pianxiang="du", weapon_type="amkhi", stat_primary="zhiJue", stat_secondary="shenFa",
            skill=make_skill(
                "skill_gh_truy_hon_doc_tieu", "Truy Hồn Độc Tiêu", "Soul-Chasing Venom Dart",
                "Phi tiêu tẩm độc tầm 245px xuyên 8% giáp, gây độc sát thương liên tục và giảm 15% hồi máu địch trong 4.0 giây.",
                "245px poison dart (8% Armor Pierce) inflicting Poison DoT and -15% enemy healing for 4.0s.",
                slot_type="basic", skill_tier="vo", weapon_type="amkhi", pianxiang="du",
                wei_li=96, mp_cost=7, cooldown_sec=0, mult=1.40, pierce=0.08,
                tags=["external", "poison", "ranged", "projectile", "giang_ho", "tier_vo"],
            ),
        ),
        dict(
            scroll_id="giang_ho_man_thien_hoa_vu", prefix="ghmthv", name_vi="Mãn Thiên Hoa Vũ", name_en="Sky-Filling Blossom Rain",
            sect_id=None, tier=3, pianxiang="du", weapon_type="amkhi", stat_primary="zhiJue", stat_secondary="shenFa",
            skill=make_skill(
                "skill_gh_man_thien_hoa_vu", "Mãn Thiên Hoa Vũ", "Sky-Filling Blossom Rain",
                "Tuyệt kỹ ám khí tung quạt 3 phi tiêu góc 35° tầm 250px gây độc sát thương liên tục; độc quyền rơi từ Rương Bí Cảnh và Kỳ Ngộ.",
                "Master hidden-weapon technique fanning 3 venom darts across 35 deg (250px range) with Poison DoT; exclusive to Dungeon Chests and Encounters.",
                slot_type="basic", skill_tier="tuyet", weapon_type="amkhi", pianxiang="du",
                wei_li=146, mp_cost=13, cooldown_sec=0, mult=1.84, pierce=0.14,
                tags=["external", "poison", "ranged", "projectile", "giang_ho", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="giang_ho_bao_vu_le_hoa_cham", prefix="ghbvlhc", name_vi="Bạo Vũ Lê Hoa Châm", name_en="Storm-Rain Pear Blossom Needle",
            sect_id=None, tier=5, pianxiang="du", weapon_type="amkhi", stat_primary="zhiJue", stat_secondary="shenFa",
            skill=make_skill(
                "skill_gh_bao_vu_le_hoa_cham", "Bạo Vũ Lê Hoa Châm", "Storm-Rain Pear Blossom Needle",
                "Liên xạ 5 ngân châm xuyên 18% giáp; trúng đủ 5 châm kích hoạt Toái Mạch bùng nổ xuyên giáp và giảm 20% tốc đánh địch 3.0 giây.",
                "Rapid 5-needle burst (18% Armor Pierce); landing all 5 needles triggers Meridian-Shatter bonus pierce burst and -20% enemy Attack Speed (3.0s).",
                slot_type="basic", skill_tier="tran", weapon_type="amkhi", pianxiang="du",
                wei_li=224, mp_cost=22, cooldown_sec=0, mult=2.34, pierce=0.18,
                tags=["external", "poison", "ranged", "projectile", "giang_ho", "tier_tran"],
            ),
        ),
        dict(
            scroll_id="giang_ho_that_luat_doan_hon_tieu", prefix="ghtldht", name_vi="Thất Luật Đoạn Hồn Tiêu", name_en="Seven-Tone Soul-Severing Flute",
            sect_id=None, tier=3, pianxiang="yin", weapon_type="amluat", stat_primary="neiLi", stat_secondary="jingJue",
            skill=make_skill(
                "skill_gh_that_luat_doan_hon_tieu", "Thất Luật Đoạn Hồn Tiêu", "Seven-Tone Soul-Severing Flute",
                "Phát sóng âm lưỡi liềm nội công xuyên thấu tầm 275px xuyên 14% giáp và giảm 12% sát thương địch gây ra trong 3.0 giây.",
                "275px piercing Internal sonic crescent wave with 14% Armor Pierce and -12% enemy outgoing damage for 3.0s.",
                slot_type="basic", skill_tier="tuyet", weapon_type="amluat", pianxiang="yin",
                wei_li=150, mp_cost=13, cooldown_sec=0, mult=1.88, pierce=0.14,
                tags=["internal", "ranged", "projectile", "giang_ho", "tier_tuyet"],
            ),
        ),
        dict(
            scroll_id="giang_ho_bich_hai_trieu_sinh_khuc", prefix="ghbhtsk", name_vi="Bích Hải Triều Sinh Khúc", name_en="Jade Sea Rising Tide Melody",
            sect_id=None, tier=5, pianxiang="yin", weapon_type="amluat", stat_primary="neiLi", stat_secondary="jingJue",
            skill=make_skill(
                "skill_gh_bich_hai_trieu_sinh_khuc", "Bích Hải Triều Sinh Khúc", "Jade Sea Rising Tide Melody",
                "Triệu sóng triều âm luật tầm 250px diện rộng 115px xuyên 20% giáp, dội thêm 1 nhịp dư âm 50% uy lực sau 0.25 giây và giảm 20% tốc đánh cùng 20% tốc chạy địch 3.0 giây.",
                "250px range 115px AoE Internal tidal sonic burst (20% Armor Pierce) with a 50% power echo pulse 0.25s later and -20% Attack Speed and Move Speed (3.0s).",
                slot_type="basic", skill_tier="tran", weapon_type="amluat", pianxiang="yin",
                wei_li=230, mp_cost=23, cooldown_sec=0, mult=2.38, pierce=0.20,
                tags=["internal", "ranged", "ground_aoe", "giang_ho", "tier_tran"],
            ),
        ),
        dict(
            scroll_id="giang_ho_kim_nhan_cong", prefix="ghknc", name_vi="Kim Nhạn Công", name_en="Golden Goose Lightfoot",
            sect_id=None, tier=2, pianxiang="rou", weapon_type="any", stat_primary="shenFa", stat_secondary="jingJue",
            skill=make_skill(
                "skill_gh_kim_nhan_cong", "Kim Nhạn Công", "Golden Goose Lightfoot",
                "Lướt gió 165px kèm 0.28 giây vô địch, mặc định lùi né mục tiêu khi không giữ WASD và tăng +20% tốc chạy trong 2.0 giây sau khi đáp đất.",
                "165px wind-streak glide with 0.28s i-frames; back-steps away from target when WASD is idle and grants +20% Move Speed for 2.0s on landing.",
                slot_type="agile", skill_tier="than", weapon_type="any", pianxiang="rou",
                wei_li=106, mp_cost=10, cooldown_sec=4.5, mult=1.30, pierce=0.04,
                tags=["external", "dash", "iframe", "giang_ho", "tier_than"],
            ),
        ),
        dict(
            scroll_id="giang_ho_lang_ba_vi_bo", prefix="ghlbvb", name_vi="Lăng Ba Vi Bộ", name_en="Rippling Wave Subtle Steps",
            sect_id=None, tier=5, pianxiang="rou", weapon_type="any", stat_primary="shenFa", stat_secondary="jingJue",
            skill=make_skill(
                "skill_gh_lang_ba_vi_bo", "Lăng Ba Vi Bộ", "Rippling Wave Subtle Steps",
                "Thân pháp Bát Quái 3 tầng tích tụ (hồi 4.2 giây) lướt ảo ảnh 130px kèm 0.32 giây vô địch; mỗi bước tăng +12% Né Tránh 3.0 giây (tối đa 2 tầng) và hồi 4% nội lực tối đa.",
                "3-charge Bagua mirage step (4.2s recharge, 130px) with 0.32s i-frames; each step grants +12% Dodge Rate for 3.0s (max 2 stacks) and restores 4% MaxMP.",
                slot_type="agile", skill_tier="than", weapon_type="any", pianxiang="rou",
                wei_li=140, mp_cost=9, cooldown_sec=4.2, mult=1.20, pierce=0.04,
                tags=["internal", "dash", "iframe", "giang_ho", "tier_than", "tier_tran"],
            ),
        ),
    ]
    return [build_martial_skill_manual(**s) for s in specs]


BASIC_ORIGIN_DESCS: dict[str, tuple[str, str]] = {
    "skill_basic_quyen_phap": (
        "Quyền cước ngoại công 0.78 giây tầm 94px góc 105°. Đạt Cao Cấp (2.700 lần xuất chiêu) tăng +25% Phá Thế và hồi 1 nội lực khi Bạo Kích.",
        "External fist strike (0.78s, 94px, 105 deg). At Cao Cap (2,700 casts), grants +25% Break Damage and restores 1 MP on Crit.",
    ),
    "skill_basic_dao_phap": (
        "Đao chém ngoại công 0.88 giây tầm 108px góc 145°. Đạt Cao Cấp mở rộng góc chém 165° và gây chảy máu nhẹ trong 3.0 giây.",
        "External saber sweep (0.88s, 108px, 145 deg). At Cao Cap, widens arc to 165 deg and inflicts light Bleed for 3.0s.",
    ),
    "skill_basic_con_phap": (
        "Côn quét ngoại công 0.92 giây tầm 122px góc 140° xuyên 8% giáp. Đạt Cao Cấp tăng lên 15% xuyên giáp và đẩy lùi nhẹ 14px quái thường.",
        "External staff sweep (0.92s, 122px, 140 deg, 8% Armor Pierce). At Cao Cap, rises to 15% Armor Pierce plus 14px light knockback on normal mobs.",
    ),
    "skill_basic_kiem_phap": (
        "Kiếm chém ngoại công 0.82 giây tầm 108px góc 125°. Đạt Cao Cấp tăng +8% tỷ lệ Bạo Kích và mở rộng tầm đánh lên 118px.",
        "External sword slash (0.82s, 108px, 125 deg). At Cao Cap, grants +8% bonus Crit Rate and extends reach to 118px.",
    ),
    "skill_basic_am_khi": (
        "Phóng ám khí ngoại công 0.80 giây tầm 210px. Đạt Cao Cấp xuyên thấu thêm 1 mục tiêu trên đường bay.",
        "External hidden-weapon bolt (0.80s, 210px range). At Cao Cap, pierces through 1 additional enemy.",
    ),
    "skill_basic_tieu_phap": (
        "Phát sóng âm nội công 0.86 giây tầm 205px. Đạt Cao Cấp lan tỏa diện rộng 56px khi trúng và làm chậm 10% tốc chạy địch trong 1.5 giây.",
        "Internal sonic projectile (0.86s, 205px range). At Cao Cap, splashes 56px AoE on hit and inflicts -10% Move Speed for 1.5s.",
    ),
}


def update_locales(manuals: list[dict[str, Any]]) -> None:
    vi = json.loads(VI_JSON.read_text(encoding="utf-8"))
    en = json.loads(EN_JSON.read_text(encoding="utf-8"))

    for loc, is_vi in ((vi, True), (en, False)):
        xinfa = loc.setdefault("xinfa", {})
        scrolls = xinfa.setdefault("scrolls", {})
        nodes = xinfa.setdefault("nodes", {})
        passives = xinfa.setdefault("passive", {})
        passive_descs = xinfa.setdefault("passiveDesc", {})
        skills_map = loc.setdefault("skills", {})

        for m in manuals:
            scrolls[m["id"]] = m["nameVi"] if is_vi else m["nameEn"]
            for n in m["nodes"]:
                nodes[n["id"]] = n["nameVi"] if is_vi else n["nameEn"]
            for p in m["passives"]:
                passives[p["id"]] = p["nameVi"] if is_vi else p["nameEn"]
                passive_descs[p["id"]] = p["descVi"] if is_vi else p["descEn"]
            for s in m["skills"]:
                skills_map[s["id"]] = {
                    "name": s["nameVi"] if is_vi else s["nameEn"],
                    "desc": s["descVi"] if is_vi else s["descEn"],
                }

        for sid, (d_vi, d_en) in BASIC_ORIGIN_DESCS.items():
            if sid in skills_map and isinstance(skills_map[sid], dict):
                skills_map[sid]["desc"] = d_vi if is_vi else d_en

        v3_vo_hoc = loc.get("v3", {}).get("voHoc", {})
        if isinstance(v3_vo_hoc, dict) and isinstance(v3_vo_hoc.get("slotHotkeys"), dict):
            v3_vo_hoc["slotHotkeys"]["slot3"] = "[Space]"

    VI_JSON.write_text(json.dumps(vi, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    EN_JSON.write_text(json.dumps(en, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    heart_methods = build_heart_methods()
    martial_skills = build_martial_skill_manuals()
    all_manuals = heart_methods + martial_skills

    # Strict invariants verification before writing.
    assert len(heart_methods) == 15, f"Expected 15 heart methods, got {len(heart_methods)}"
    assert len(martial_skills) == 27, f"Expected 27 martial skill manuals, got {len(martial_skills)}"
    assert len(all_manuals) == 42, f"Expected 42 total manuals, got {len(all_manuals)}"

    seen_scrolls: set[str] = set()
    seen_nodes: set[str] = set()
    seen_skills: set[str] = set()
    seen_passives: set[str] = set()
    parry_skills: list[str] = []

    for m in all_manuals:
        assert m["id"] not in seen_scrolls, f"Duplicate scroll: {m['id']}"
        seen_scrolls.add(m["id"])
        assert not m["enablesExchangePianxiang"], f"EXCHANGE_PIANXIANG forbidden on {m['id']}"
        node_ids = {n["id"] for n in m["nodes"]}
        for n in m["nodes"]:
            assert n["id"] not in seen_nodes, f"Duplicate node: {n['id']}"
            seen_nodes.add(n["id"])
            for pre in n["prereqNodeIds"]:
                assert pre in node_ids, f"Missing prereq {pre} in {m['id']}"
        if m["manualCategory"] == "heart_method":
            assert len(m["skills"]) == 0, f"Heart method {m['id']} must have 0 skills"
            assert 2 <= len(m["passives"]) <= 3, f"Heart method {m['id']} must have 2..3 passives"
        else:
            assert len(m["skills"]) == 1, f"Martial manual {m['id']} must have 1 skill"
            assert len(m["passives"]) == 0, f"Martial manual {m['id']} must have 0 passives"
            assert m["chuThienPerSec"] == 0, f"Martial manual {m['id']} must have 0 chuThienPerSec"
        for s in m["skills"]:
            assert s["id"] not in seen_skills, f"Duplicate skill: {s['id']}"
            seen_skills.add(s["id"])
            if s["slotType"] == "basic":
                assert s["cooldownSec"] == 0, f"Auto skill {s['id']} must have 0s CD"
                assert s["mpCost"] > 0, f"Auto skill {s['id']} must have MP cost > 0"
            if s["hasIntrinsicParry"]:
                parry_skills.append(s["id"])
        for p in m["passives"]:
            assert p["id"] not in seen_passives, f"Duplicate passive: {p['id']}"
            seen_passives.add(p["id"])
            assert "EXCHANGE_PIANXIANG" not in p["specialEffectTags"], f"EXCHANGE_PIANXIANG tag forbidden on {p['id']}"
            assert "|" not in p["descVi"] and "|" not in p["descEn"], f"Pipe char forbidden in {p['id']}"

    assert sorted(parry_skills) == ["vo_dang_thai_cuc_kiem", "vo_dang_thai_cuc_quyen"], f"Unexpected parry skills: {parry_skills}"

    dataset = {
        "schemaVersion": "3.4.0-xinfa-port",
        "generatedFrom": [
            "XiaYiZhanJiangHu1 (resources.assets/db.txt: 111 player xinfas, 130 talent_graph pages, 254 skills, 199 passives)",
            "HiepKhachHanh Wuxia v3.4 Unified 42-Manual Split (15 Heart Methods + 27 Bi Kip Vo Hoc)",
            "Kim Dung Canonical Martial Arts",
        ],
        "v34Rules": {
            "twoActiveSkillSlotsPlusIntrinsicQ": False,
            "hardMpGateOnAllAutoSkills": True,
            "attackSpeedAndMultiHitIcdRestored": True,
            "zeroExchangePianxiang": True,
            "heartMethodsCount": 15,
            "martialSkillManualsCount": 27,
            "intrinsicParrySkillIds": [],
        },
        "heartMethods": all_manuals,
    }
    OUT_JSON.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if "--skip-locales" not in sys.argv[1:]:
        update_locales(all_manuals)
    print(
        f"Built v3.4 dataset: {len(all_manuals)} manuals "
        f"({len(heart_methods)} heart_method, {len(martial_skills)} martial_skill), "
        f"{len(seen_nodes)} DAG nodes, {len(seen_skills)} skills, {len(seen_passives)} passives."
    )


if __name__ == "__main__":
    main()
