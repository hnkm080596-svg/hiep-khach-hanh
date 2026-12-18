# 12 — `Chiến Bào Phổ` 6 Ô Đa Trang, `Mã Phu`, Thang Trang Bị 3 Bậc, Đồ Phổ (`12+12`) & `7` Khoáng Thạch (`Hướng 2B · v3.4`)

> **Phiên bản:** `Hướng 2B (v3.4 Clean-Break)` | **Tham chiếu code:** `src/core/equipment/{EquipmentSystem,EquipmentV3Module,EquipmentV3Policy,RealForgingSystem,V3SubAffixCatalog,WorldUniqueContract}.ts`, `src/data/equipment/{blueprintsAndMineralsCatalog,gemsAndItemsCatalog}.ts`, `src/data/shops/starterMerchantCatalog.ts` | **Liên chương:** [08 — Chiến Đấu 2 Ô & Khóa Vũ Khí](./08-martial-arts-combat-heart-methods.md), [10 — Tốc Độ Đánh & Hệ Chỉ Số 7 Tầng](./10-combat-pipeline-stats-elements.md), [14 — Công Tượng & Chợ P2P](./14-professions-production-market.md).

> **Chốt Kiến Trúc Hướng 2B ("Giữ Vỏ Sạch — Thay Ruột Thuần Kiếm Hiệp"):**
> - **Gỡ bỏ sạch `12` Bộ Trang Bị `[2/4/6]` & `10` Bảo Thạch `3→1` / Lỗ Khảm / Đá Trợ Rèn:** Không còn `EquipmentSetCombatRunner`, `GemTierSystem`, tab Hợp Ngọc thứ 3, cờ bảo vệ đồ Bộ hay ô khảm ngọc.
> - **Giữ `SAVE_SCHEMA_VERSION = 3` (tương thích `firestore.rules`):** Clean-break — save cũ không hợp lệ reset sạch về mặc định khi nạp (`SessionRestoreHelper.ts`), đồng thời khóa `spritePackId = 'hero_mortal_auth'`.

---

## 1. `Chiến Bào Phổ` (6 Ô Đa Trang), Túi Đồ & `Mã Phu`

### 1.1. Sáu (`6`) Ô Chiến Đấu Trên Mỗi Trang `Chiến Bào Phổ` (`Tầng 2 — ATT_TYPE_EQUIP`)
1. `weapon` → **Binh Khí** *(quyết định `WeaponType ∈ {kiem, dao, con, quyen, amkhi, amluat}` cho **Khóa Vũ Khí lúc Cast** Ch. #08 và cung cấp **`Uy Lực Vũ Khí` (`WeaponWeiLi`)**; tay không mặc định `quyen` `65% WeaponWeiLi`).*
2. `helmet` → **Mũ / Quan Mạo** *(HP nền, Cảnh Giác, Nội Phòng `[46]`)*
3. `armor` → **Giáp / Y Phục** *(HP nền, Căn Cốt, Đỡ Đòn `GE_DANG`)*
4. `boots` → **Giày / Hài** *(Thân Pháp, Khinh Công, Né Tránh)*
5. `ring` → **Nhẫn** *(Tí Lực / Nội Lực, Trực Giác, Bạo Kích, Phá Chiêu `PO_ZHAO`)*
6. `necklace` → **Ngọc Bội** *(Nội Lực, MP nền, điểm **5 Thiên Hướng**)*

### 1.2. Đa Trang `Chiến Bào Phổ`, Mở Rộng Túi & Điều Kiện Mặc Theo Lục Căn Tự Tu (`stat_requirement_unmet` — Phương Án 2 + 2B)
- **Đa Trang `Chiến Bào Phổ` (tối đa `3` trang):** Trang 1 miễn phí; Trang 2 mở bằng **`10,000` Bạc + `genGu >= 35` hoặc `tiLi >= 35` tự tu**; Trang 3 mở bằng **`30,000` Bạc + `genGu >= 85` tự tu** (cần mở Trang 2; 0 khóa `realmId`). Đổi trang ngoài giao chiến (`inCombat === false`) giữ nguyên đồ trên từng trang.
- **Túi Trang Bị (`40 → 160`) & Kho Trữ Vật (`70 → 280`):** Mở từng ô với chi phí `min(1,000,000, 500 × 2^n)` Bạc.
- **Điều Kiện Mặc Theo Lục Căn Tự Tu (`stat_requirement_unmet`, Zero Gear Recursion):** Bỏ `realm_requirement_unmet` và bỏ `clampItemRealmToCharacterRealm` (`EquipmentV3Module.ts` giữ nguyên 100% `tierIndex` gốc của trang bị & khoáng thạch). Bậc `0` yêu cầu `0`; Bậc `1 / 2 / 3` yêu cầu **`[30, 75, 135]`** (Đồ Phổ Danh Phẩm `+15%`: **`[35, 86, 155]`**) chỉ số **tự tu** (`computeSelfCultivatedBaseStats` = L0 + L1 + L5, tuyệt đối **không tính L2 Trang Bị**):
  - `saber / spear_staff / fist` → `tiLi` | `sword / hidden_weapon / boots` → `shenFa` | `instrument / ring / necklace` → `neiLi` | `helmet / armor` → `genGu`.
- **Số Lần Rèn (`forgeUsesRemaining` — Xóa Bỏ Độ Bền `0..100`):** Giới hạn lượt Tẩy / Tinh Luyện theo phẩm chất: **Phàm `2` · Khá `3` · Hiếm `4` · Sử Thi `5` · Tuyệt `6`**. Khi về `0`, đồ vẫn dùng chiến đấu `100%` nhưng khóa Tẩy / Tinh Luyện vĩnh viễn.
- **Ngựa (`Mount` — `Mã Phu`):** Hệ nâng cấp tuyến tính độc lập tại `Mã Phu`, không nằm trong Túi Trang Bị và không thể phân giải.

---

## 2. Thang Trang Bị Thuần Kiếm Hiệp 3 Bậc (Đều Có Cố Định + Ngẫu Nhiên)

| Bậc (`tierOrigin`) | Nguồn Nhận | Thành Phần Cố Định (Deterministic) | Thành Phần Ngẫu Nhiên (Random) |
|---|---|---|---|
| **Tầng 1 — Thương Hội (`merchant`)** | Mua bằng Bạc tại Thương Hội NPC | Chỉ số nền thấp hơn đồ rèn ~`15%` (`0.85×`), `0` nội tại | Luôn phẩm chất **Phàm (`common`)**, roll biên độ nền **`±10%`** (`baseRollFactor ∈ [0.90, 1.10]`), **`1` dòng phụ nhỏ**, `2` lượt rèn |
| **Tầng 2A — Đồ Phổ Phổ Thông (`basic_blueprint`)** | `12` Đồ Phổ (`weapon/armor/accessory × 4` cảnh giới) bán tại Thương Hội | `100%` chỉ số nền chuẩn cảnh giới + tùy chọn dung luyện `1` Khoáng Thạch Quý | Roll phẩm chất **`Phàm → Tuyệt`** (Công Tượng thấp vẫn có thể ra Phàm) + `1..4` dòng phụ `v3SubAffixes` |
| **Tầng 2B — Đồ Phổ Danh Phẩm (`masterwork_blueprint`)** | `12` Đồ Phổ hiếm rơi từ `7` Bí Cảnh / `5` Thủ Lĩnh Thế Giới | Tên riêng + chỉ số nền **`+12%`** (`1.12×`) + **`1` Nội Tại cố định** (`blueprintPassiveId`) + tùy chọn Khoáng Thạch | Roll phẩm chất **`Phàm → Tuyệt`** + `2..4` dòng phụ `v3SubAffixes` |
| **Tầng 3 — Thần Binh Độc Tôn (`world_unique`)** | Hợp đồng **Dormant** (`WorldUniqueContract.ts`, `0` drop bản này) | Khung `WorldUniqueRecord`, thiên mệnh cố định **`7–14` ngày**, danh sách live rỗng `[]` | Roll dòng phụ khóa cố định theo nhiệm kỳ sở hữu |

### 2.1. Danh Sách 12 Đồ Phổ Danh Phẩm & Nội Tại Riêng (`blueprintsAndMineralsCatalog.ts`)
1. `bp_mw_lan_bi_trien_thu` (**Lân Bì Triền Thủ Phổ**, `weapon/fist`, `postnatal`, `dungeon_tang_kinh_cac` / `dungeon_huyet_tri_luyen_cot`) → **Liên Hoàn Kình** (`+6%` `multiHitRate`)
2. `bp_mw_tinh_tam_quan_mao` (**Tịnh Tâm Quan Mạo Phổ**, `helmet`, `postnatal`, `dungeon_tang_kinh_cac`) → **Minh Kính Chỉ Thủy** (`+10` `jingJue` & `+1%` `regenMpTurnPct`)
3. `bp_mw_thanh_suong_kiem` (**Thanh Sương Kiếm Phổ**, `weapon/sword`, `innate`, `dungeon_co_lo_ren` / `boss_gold_water`) → **Khinh Kiếm Xuyên Hư** (`+8%` `armorPenRate`, tôn trọng sàn `0.25`)
4. `bp_mw_nhan_linh_dao` (**Nhạn Linh Đao Phổ**, `weapon/saber`, `innate`, `dungeon_co_lo_ren` / `dungeon_huyet_tri_luyen_cot`) → **Trọng Đao Phá Thuẫn** (`+18` `breakBlockRating` & `+6%` `externalDamageBonusPct`)
5. `bp_mw_tat_phong_ngoa` (**Tật Phong Khinh Ngoa Phổ**, `boots`, `innate`, `dungeon_duoc_vuong_coc` / `boss_gold_wood`) → **Lăng Không Bộ** (`+8%` `moveSpeedMultiplier` & `+5%` `dodgeRate`)
6. `bp_mw_huyen_thiet_con` (**Huyền Thiết Tề Mi Côn Phổ**, `weapon/spear_staff`, `grandmaster`, `dungeon_tu_bao_son_trang` / `boss_gold_metal`) → **Trầm Côn Chấn Địa** (`+22` `blockRating` & `+5%` `neiDefenceAddRate`)
7. `bp_mw_khong_tuoc_tram` (**Khổng Tước Linh Trâm Phổ**, `weapon/hidden_weapon`, `grandmaster`, `dungeon_duoc_vuong_coc` / `boss_gold_wood`) → **Tật Ảnh Đoạt Mệnh** (`+6%` `critRate` & `+6%` `attackSpeedPct`)
8. `bp_mw_luc_khoi_cam` (**Lục Khởi Tiêu Cầm Phổ**, `weapon/instrument`, `grandmaster`, `dungeon_tu_bao_son_trang` / `dungeon_vo_lam_loi_dai_tuan`) → **Thanh Âm Tụ Khí** (`-8%` `mpCostReductionRate` & `+6%` `internalDamageBonusPct`)
9. `bp_mw_o_kim_nhuyen_giap` (**Ô Kim Nhuyễn Giáp Phổ**, `armor`, `grandmaster`, `dungeon_tu_bao_son_trang` / `boss_gold_earth`) → **Hộ Tâm Nhuyễn Giáp** (`+8%` `neiDefenceAddRate` & `+12%` HP gốc trang bị)
10. `bp_mw_huyen_ngoc_chi` (**Huyền Ngọc Hộ Chỉ Phổ**, `ring`, `grandmaster`, `dungeon_vo_lam_loi_dai_tuan` / `boss_gold_fire`) → **Nhất Kích Tất Trung** (`+18` `zhiJue` & `+5%` `accuracy`)
11. `bp_mw_bang_tam_ngoc_boi` (**Băng Tằm Ngọc Bội Phổ**, `necklace`, `great_grandmaster`, `dungeon_tu_tuong_dai_boss`) → **Điều Hòa Kinh Mạch** (`+12%` `healingEffectiveness` & `+1.5%` `regenHpTurnPct`)
12. `bp_mw_thien_cong_luyen_khi` (**Thiên Công Luyện Khí Phổ**, `armor` hoặc `weapon` tự chọn loại, `great_grandmaster`, `dungeon_tu_tuong_dai_boss`) → **Vô Song Tạo Nghệ** (`+1` `forgeUsesTotal`/`forgeUsesRemaining` ngay khi đúc & `+5%` `allDamageBonusPct`)

---

## 3. Rèn Đồ Bắt Buộc Theo Đồ Phổ (`100%` Blueprint-Gated) & `7` Khoáng Thạch Quý

- **Cấm rèn mò không có Đồ Phổ (`RealForgingSystem.ts`):** Mọi lần rèn tại `CongTuongForgePanel.vue` (chỉ có 2 tab: **Rèn Đồ `craft`** & **Tôi Luyện `enhance`**) bắt buộc tiêu hao **`1` Đồ Phổ** từ `equipment.materials`, nguyên liệu cảnh giới, Bạc và Hoạt Lực (`+100/140/180/240` EXP Công Tượng; các thao tác hậu kỳ = `0` EXP).
- **Khoáng Thạch Quý (1 Bậc Thống Nhất — KHÔNG ghép `3→1`):** Tùy chọn dung luyện ngay lúc đúc để khảm vĩnh viễn vào món đồ (`infusedMineralId`), tiêu hao theo cảnh giới Đồ Phổ (`postnatal: 1`, `innate: 2`, `grandmaster: 3`, `great_grandmaster: 5`), chỉ số scale theo bậc `0..3`:
  1. `han_thiet` (**Hàn Thiết**): `+[3,6,9,12]` `yin` & `+[3,5,7.5,10]%` `accuracy`
  2. `xich_viem_dong` (**Xích Viêm Đồng**): `+[3,6,9,12]` `yang` & `+[2,4,6,8]%` `allDamageBonusPct`
  3. `huyen_thiet_khoang` (**Huyền Thiết Nguyên Khoáng**): `+[3,6,9,12]` `gang` & `+[8,13,19,25]` `breakBlockRating` (binh khí/trang sức) hoặc `blockRating` (giáp/mũ/giày)
  4. `to_bang_tam` (**Tơ Băng Tằm**): `+[3,6,9,12]` `rou` & `+[1,1.5,2,3]%` `regenHpTurnPct` + `+[2,3,4.5,6]%` `dodgeRate`
  5. `bich_lan_tinh` (**Bích Lân Khoáng**): `+[3,6,9,12]` `du` & `+[2,3,4.5,6]%` `leechRate`
  6. `van_thiet_sa` (**Thiên Ngoại Vẫn Thiết**): trung tính, `+[2,4,6,8]%` `critRate` & kích hoạt nguồn Trọng Kích `×1.8`
  7. `thanh_ngoc_tuy` (**Thanh Ngọc Tủy**): trung tính, `+[2,4,6,8]%` `attackSpeedPct` & `-[3,5,7.5,10]%` `mpCostReductionRate`
- **Nguồn Rơi Hiếm (`SharedResourceWorld.ts` + `DungeonSystem.ts`):** Mạch thế giới vô hạn `0s` rơi Khoáng Thạch Quý `2–3%`; mạch tranh đoạt `90–120s` rơi `12–18%`; Bí Cảnh & Thủ Lĩnh Thế Giới rơi Khoáng Thạch Quý + Đồ Phổ Danh Phẩm ở mức `25–40%`.
