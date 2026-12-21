# Phụ Lục 11A — Bestiary `EnemyStatsV3`, `6` Hào Quang JX1 Live, `36` Bãi Quái & `5` Đại Boss (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat` | **Tham chiếu code:** `src/core/combat/EnemyStatsV3.ts`, `src/core/world-combat/EnemySkillAndPhaseAi.ts`, `src/data/enemies/{wave1Mobs,wave4WorldSpawns,wave6WildernessSpawns}.ts`, `src/data/world/safeZoneBounds.ts` | **Liên chương:** [11 — Quái, Bí Cảnh 3D & Quỹ Thể Lực](./11-enemies-dungeons-drops-stamina.md), [10 — Đường Ống Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md).

---

## 1. Bảng Chỉ Số Quái `EnemyStatsV3.ts` (`REALM_ENEMY_SCALING_TABLE` — `v3.3`)

Toàn bộ **`17` mẫu quái (`WAVE1_ENEMY_TEMPLATES`)** và **`36` bãi quái (`55` cá thể sống)** vận hành trên 60Hz `WorldCombatRuntime.ts`, dùng 100% GLB chiến đấu (`0` pack `npc_*`), **`0 equipmentRolls`**, rơi nguyên liệu thô theo vùng (`REGIONAL_RAW_DROP_TABLES`).

| Cảnh Giới (`RealmId`) | Quái Thường (`normal`) | Tinh Anh (`elite`) | Thủ Lĩnh (`leader`) | Đại Boss (`boss`) | Thanh Phá Thế (`Break`) | Thưởng `Võ Học` (`combatExp`) |
|---|---|---|---|---|---|---|
| **`postnatal`** *(Hậu Thiên)* | `900..1,250` HP *(bãi tân thủ `650..900`)* | `2,400` HP | `3,800` HP | `6,500` HP | `100 / 180 / 240 / 300` | `32 / 90 / 150 / 320` |
| **`innate`** *(Tiên Thiên)* | `3,200..4,200` HP | `8,500` HP | `14,000` HP | `24,000` HP | `130 / 230 / 310 / 420` | `75 / 210 / 340 / 760` |
| **`grandmaster`** *(Tông Sư)* | `11,000..15,000` HP | `32,000` HP | `52,000` HP | `85,000` HP | `170 / 300 / 400 / 560` | `160 / 440 / 720 / 1,600` |
| **`great_grandmaster`** *(Đại Tông Sư)* | `32,000..45,000` HP | `95,000` HP | `140,000` HP | `180,000..260,000` HP | `220 / 380 / 520 / 750` | `320 / 880 / 1,450 / 3,200` |
| *`martial_sovereign` (Dormant)* | *`75,000..98,000` HP* | *`220,000` HP* | *`340,000` HP* | *`480,000..620,000` HP* | *`280..920`* | *`580..5,800`* |
| *`martial_monarch` (Dormant)* | *`140,000..185,000` HP* | *`410,000` HP* | *`640,000` HP* | *`900,000..1,150,000` HP* | *`340..1,120`* | *`950..9,600`* |

---

## 2. Sáu Hào Quang JX1 Live (`AURA_STAT_TABLE` & `WorldCombatEnemyHooksHelper.ts`)

| ID (`Jx1AuraAffixId`) | Tên Hiển Thị | Chỉ Số & Cơ Chế Thực Thi Live 60Hz (`v3.3`) | Khắc Chế |
|---|---|---|---|
| `phan_chan` | **Phản Chấn** | `+10%` MaxHP, phản **`12%`** sát thương cận chiến qua `EntityVitalsSystem` | Đánh tầm xa hoặc `[Q]` Phản Đòn chuẩn cửa sổ |
| `tat_phong` | **Tật Phong** | **`+25%`** Tốc Di Chuyển & Tốc Ra Đòn | Khống chế Choáng (`STUN`) hoặc né `[Shift]` |
| `thiet_huyet` | **Thiết Huyết** | **`+60%` MaxHP**, `+8` Kháng toàn hệ | Xuyên Nội Phòng (`armorPierceFraction`) & Bạo Kích |
| `doc_vu` | **Độc Vụ** | `+15%` MaxHP, xung độc AoE mỗi **`2.0s`** bán kính **`135px`** (`0.35×` lực đánh) qua `EntityVitalsSystem` | Rời vùng độc hoặc dùng Đan Giải Độc (`Y Thuật`) |
| `ho_khang` | **Hộ Kháng** | `+25%` MaxHP, **`+28`** Kháng toàn hệ | Đổi Ngoại Công, bật `EXCHANGE_PIANXIANG` hoặc `am_duong_4` |
| `cuong_bao` | **Cuồng Bạo** | `+20%` HP, `+15%` tốc độ, `+12%` Bạo, `+15%` sát thương & **Cuồng Nộ `< 40%` HP** | Canh Telegraph Vàng `[Q]` / Đỏ `[Shift]` & dồn sau lưng (`×1.2`) |

---

## 3. Phân Bố `36` Bãi Quái Live & `5` Đại Boss Hoàng Kim Trên Thế Giới 3D (`v3.3`)

Mọi bãi quái đều đặt **ngoài ranh giới an toàn `safeZoneBounds.ts`** (4 bản đồ `always_safe` gồm Vân Tê Đảo, Thủy Vân, Trung Châu, Ô Nham không có quái chủ động):

| Bản Đồ (`zoneId`) | Chế Độ An Toàn | Bãi Quái & Số Cá Thể | Đại Boss Hoàng Kim (`GOLDEN_WORLD_BOSS_LOCATORS` — `[Chỉ Đường]`) |
|---|---|---|---|
| `zone_starter_courtyard` *(Thạch Khê Thôn)* | `mixed` | `6` bãi (`9` cá thể: Sơn Tặc, Cung Thủ, Võ Tặc, Tinh Anh Thiết Huyết, Mộc Nhân bất tử) | *(Vùng tân thủ — không thả Đại Boss Hoàng Kim)* |
| `road_so_cap_giang_nam` *(Quan Đạo Giang Nam)* | `always_unsafe` | `5` bãi (`8` cá thể: Đao Khách, Cung Thủ, Thương Khách, Ám Khí Thủ, Tinh Anh Tật Phong) | *(Tuyến Hộ Tiêu Thường Tiêu & Trân Bảo Tiêu)* |
| `road_hiem_dia_tay_nam` *(Hẻm Núi Tây Nam)* | `always_unsafe` | `6` bãi (`9` cá thể: Thương Khách, Ám Khí Thủ, Độc Sư, Tinh Anh, Tâm Ma Tông Sư, Đại Boss) | **`boss_gold_fire` — Xích Diễm Pháp Vương** (`grandmaster`, `(3600, 1680)`) |
| `sect_tung_son_thieu_lam` *(Tung Sơn Thiếu Lâm)* | `mixed` | `4` bãi (`6` cá thể ngoại vi đường núi phía Bắc) | **`boss_gold_metal` — Kim Mao Sư Vương** (`innate`, `(960, 240)`) |
| `sect_vo_dang` *(Võ Đang Sơn)* | `mixed` | `4` bãi (`6` cá thể ngoại vi triền núi Tây/Bắc) | **`boss_gold_earth` — Sơn Nhạc Kim Cang** (`great_grandmaster`, `(3060, 180)`) |
| `sect_cai_bang` *(Cái Bang · Động Đình Đà)* | `mixed` | `3` bãi (`5` cá thể bờ sông Tây/Đông) | *(Chưa gán Đại Boss Hoàng Kim)* |
| `sect_dao_hoa_dao` *(Đào Hoa Đảo)* | `mixed` | `4` bãi (`6` cá thể rừng đào & vách đá Đông) | **`boss_gold_water` — Bích Ba Giao Chủ** (`grandmaster`, `(3180, 480)`) |
| `sect_ngu_doc` *(Ngũ Độc Giáo)* | `mixed` | `4` bãi (`6` cá thể đầm chướng phía Bắc) | **`boss_gold_wood` — Độc Long Miêu Cương** (`great_grandmaster`, `(960, 480)`) |
