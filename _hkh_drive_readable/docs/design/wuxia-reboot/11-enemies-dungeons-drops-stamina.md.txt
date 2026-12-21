# 11 — Quái Vật `EnemyStatsV3`, Hào Quang JX1, Boss 2 Pha, Bí Cảnh 3D & Quỹ `Thể Lực` (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat` | **Tham chiếu code:** `src/core/combat/EnemyStatsV3.ts`, `src/core/world-combat/EnemySkillAndPhaseAi.ts`, `src/core/world-combat/WorldCombatEnemyHooksHelper.ts`, `src/data/world/safeZoneBounds.ts`, `src/data/enemies/{wave1Mobs,wave4WorldSpawns,wave6WildernessSpawns}.ts`, `src/core/dungeon/DungeonArenaRuntime.ts`, `src/core/reward/ClaimResourcePool.ts` | **Liên chương:** [10 — Sát Thương 9 Bước & Telegraph Vàng/Đỏ](./10-combat-pipeline-stats-elements.md), [11A — Bestiary JX1 & Phân Bố 36 Bãi Quái](./11a-bestiary-mobs-bosses-jx1.md), [14 — 6 Lục Nghệ](./14-professions-production-market.md), [16 — Solo-First & Smart Assist AI](./16-multiplayer-and-map-studio.md), [19 — Dưỡng Thành](./19-duong-thanh-tale-of-wuxia.md), [20 — Vân Tê Đảo](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Quỹ `Thể Lực` (`ClaimResourcePool 24h`) & Hệ Tài Nguyên Thực Chiến (`v3.3`)

1. **Ranh giới tuyệt đối giữa 3 Quỹ (`v3.3`):**
   - **Quỹ 3 — `Thể Lực` (`combatStamina`, `poolMax = 480 / 600 / 720 / 840`, Dormant `960 / 1,080`, hồi đầy `24h`):** Dùng **DUY NHẤT** để **Mở Rương Thưởng 7 Bí Cảnh 3D, Thủ Lĩnh Vàng, Ám Sát Lệnh & 5 Đại Boss Hoàng Kim (`1× / 2× / 3×`, `PendingBattleRewardOffer` hạn `72h`)** — vào đấu trường 3D luôn **`0` phí**, và **thua hoặc rút lui (`retreatDungeonArena`) mất `0` Thể Lực** (`staminaLost = 0`)!
   - **Quỹ 2 — `Tinh Lực` (`poolMax = 240`, Ch. #19):** Hồi riêng `24h`, dành riêng cho **Dưỡng Thành**.
   - **Quỹ 1 — `Hoạt Lực` (`poolMax = 240`, Ch. #14 & #20):** Hồi riêng `24h`, dành riêng cho **Vân Tê Đảo 3D + 6 Lục Nghệ (`0..200`) + Hộ Tiêu PvE 3D**.
   - *(Chuyển đổi chéo qua **Trà Đạo Chuyển Khí**: phí `-20%`, trần `<= 30%/ngày` cả đầu ra lẫn đầu vào, chặn tràn `> 100%` — Ch. #01 §2.2.)*
2. **Thống nhất tài nguyên thưởng thực chiến (`v3.3` — Sửa ghi chú cũ):**
   - **`Võ Học` (`combatExp` — Kinh Nghiệm Võ Học, icon `vo-hoc.png`)** là **tài nguyên lõi chính thức** chạy song song với **`Tâm Đắc` (`insight`)** để nâng cấp Nút Võ Kỹ DAG (`Lv 1..5`) và Luyện Thể 4 Chương (`BodyMeridiansV3`). Quái dã ngoại, 7 Đấu Trường Bí Cảnh 3D và Chương 0 đều cấp trực tiếp `Võ Học` (`combatExp`) + `Tâm Đắc` (`insight`) + Nguyên liệu thô / Hạt giống / Phôi Rèn / Bảo Thạch (**`0` trang bị thành phẩm**, **`0` item Ngũ Hành / mồ côi**).
   - **Xóa bỏ 100% nút 1-click thông quan / chốt sát thương tĩnh (`damageDealt = 1,500`)** trên `DungeonRunTab.vue` và `BestiaryBossTab.vue`: mọi Bí Cảnh bắt buộc tiến vào đấu trường 3D thật qua `DungeonArenaRuntime.ts` (`enterDungeonArena`), còn 5 Đại Boss Hoàng Kim & Ám Sát Lệnh dẫn người chơi ra đúng tọa độ thế giới 3D bằng **`Kim Tuyến Dẫn Lộ` `[Chỉ Đường]` (`[F]`)**.

---

## 2. Hệ Quái `EnemyStatsV3`, Ranh Giới An Toàn (`safeZoneBounds.ts`) & Rơi Nguyên Liệu Thô

1. **Tỉ lệ chỉ số theo Cảnh Giới (`EnemyStatsV3.ts` — `REALM_ENEMY_SCALING_TABLE`):**
   - Thay thế hoàn toàn công thức HP/chỉ số phẳng cũ bằng bảng scale theo 6 Cảnh Giới (`postnatal → great_grandmaster`, Dormant `martial_sovereign / martial_monarch`), 4 tầng (`normal / elite / leader / boss`) và 7 vai trò (`melee_bruiser`, `spear_vanguard`, `ranged_archer`, `poison_adept`, `elite_champion`, `world_boss`, `training_dummy`):
     - `postnatal`: Quái Thường `900–1,250` HP *(bãi tân thủ Thạch Khê Thôn `650–900` HP)* · Tinh Anh `2,400` · Thủ Lĩnh `3,800` · Boss `6,500`.
     - `innate`: Quái Thường `3,200–4,200` · Tinh Anh `8,500` · Thủ Lĩnh `14,000` · Boss `24,000`.
     - `grandmaster`: Quái Thường `11,000–15,000` · Tinh Anh `32,000` · Thủ Lĩnh `52,000` · Boss `85,000`.
     - `great_grandmaster`: Quái Thường `32,000–45,000` · Tinh Anh `95,000` · Thủ Lĩnh `140,000` · Boss `180,000–260,000`.
2. **Phân định Ranh Giới An Toàn vs Dã Ngoại (`src/data/world/safeZoneBounds.ts`):**
   - **`4` bản đồ luôn an toàn (`always_safe`):** `tieu_vien_gia_vien`, `town_gia_hung`, `town_lac_duong` (`city_lac_duong`), `town_hac_thuy`.
   - **`6` bản đồ hỗn hợp (`mixed` — nội khu an toàn, ngoại vi/đường núi chiến đấu):** `zone_starter_courtyard` (Thạch Khê Thôn), `sect_tung_son_thieu_lam`, `sect_vo_dang`, `sect_cai_bang`, `sect_dao_hoa_dao`, `sect_ngu_doc`. Quái vật không aggro/đuổi vào vùng an toàn; `[Z]` Điều Tức & Chu Thiên online kiểm tra trực tiếp `isPositionInSafeRegion(zoneId, pos)`.
   - **`2` quan đạo chiến đấu hoàn toàn (`always_unsafe`):** `road_so_cap_giang_nam`, `road_hiem_dia_tay_nam`.
3. **Danh mục Quái Dã Ngoại & Rơi Nguyên Liệu Thô (`0` đồ thành phẩm, `0` rig `npc_*`):**
   - Toàn bộ **`17` mẫu quái (`WAVE1_ENEMY_TEMPLATES`)** trải đều trên **`36` bãi quái (`55` cá thể sống)** tại `wave1Mobs.ts`, `wave4WorldSpawns.ts`, `wave6WildernessSpawns.ts`, gồm đầy đủ **cận chiến** (*Sơn Tặc, Đao Khách, Thương Khách, Võ Tặc*), **tầm xa / ám khí / độc sư** (*Cung Thủ Lục Lâm, Ám Khí Thủ Hắc Đạo, Độc Sư Miêu Cương* bắn đạn qua `onEnemyFireProjectile`), **`3` Tinh Anh JX1**, **`5` Đại Boss Hoàng Kim**, *Tâm Ma Tông Sư*, và *Mộc Nhân Thử Chiêu* (`isImmortalDummy: true`, `0` thưởng). **100% dùng GLB chiến đấu** (`0` pack `npc_*`).
   - Khi hạ quái, `WorldCombatHitResolver.ts` gọi `rollEnemyRawMaterialDrops` từ `REGIONAL_RAW_DROP_TABLES` (chịu thưởng Phúc Duyên, bổ sung đặc sản vùng như `seed_doan_truong_thao` tại Ngũ Độc và `lua_tuyet` tại Đào Hoa Đảo): chỉ rơi **quặng, gỗ, tơ, lụa, đá rèn và hạt giống thảo dược/nông sản** — **tuyệt đối `0 equipmentRolls` (0 trang bị hoàn chỉnh)**!

---

## 3. Sáu Hào Quang JX1 Live, Boss 2 Pha & Telegraph Vàng `[Q]` / Đỏ (`WASD` / `[Space]` Thân Pháp)

1. **6 Hào Quang Tinh Anh JX1 hoạt động thực chiến (`EnemyStatsV3.ts` + `EnemySkillAndPhaseAi.ts` + `WorldCombatEnemyHooksHelper.ts`):**
   - `phan_chan` (**Phản Chấn**): `+10%` HP, phản **`12%`** sát thương cận chiến qua `EntityVitalsSystem` (`WorldCombatHitResolver.ts`).
   - `tat_phong` (**Tật Phong**): `+25%` tốc di chuyển & tốc đánh.
   - `thiet_huyet` (**Thiết Huyết**): `+60%` HP, `+8` Kháng.
   - `doc_vu` (**Độc Vụ**): `+15%` HP, mỗi **`2.0s`** phát xung độc AoE bán kính **`135px`** (`0.35×` lực đánh) qua `EntityVitalsSystem`.
   - `ho_khang` (**Hộ Kháng**): `+25%` HP, `+28` Kháng toàn hệ.
   - `cuong_bao` (**Cuồng Bạo**): `+20%` HP, `+15%` tốc độ, `+12%` Bạo kích, `+15%` sát thương & kích hoạt **Cuồng Nộ khi `< 40%` HP**.
2. **AI Boss 2 Pha & Hệ Telegraph Hai Màu (`EnemySkillAndPhaseAi.ts`):**
   - **Pha 1 → Pha 2 (`BOSS_PHASE2_HP_THRESHOLD = 0.50`):** Khi Boss tụt xuống `<= 50%` HP, tự động kích hoạt chuyển pha **Bạo Khí** (sóng xung kích `190px`, `1.35×` sát thương) và mở khóa bộ tuyệt kỹ Pha 2 (`boss_p2_red_expanding_ring`, `boss_p2_gold_blade_volley`, `boss_p2_red_venom_domain`).
   - **Telegraph Vàng (`gold_parryable` — `[Q]` Phản Đòn):** Đòn tụ lực ánh vàng (vd `elite_gold_heavy_cleave`, `boss_p1_gold_cleave`, `boss_p1_gold_thrust`, `boss_p2_gold_blade_volley`). Bấm **`[Q]` Parry** trúng cửa sổ `0.15s` (khi đang lắp chiêu `parry`) hóa giải đòn và gây **phá thế thưởng (`parryBreakBonus: +80..+120`)**!
   - **Telegraph Đỏ (`red_unparryable` — Di Chuyển / `[Space]` Thân Pháp):** Đòn hủy diệt ánh đỏ (vd `elite_red_tremor_slam`, `boss_p1_red_earthshatter`, `boss_p2_red_expanding_ring`, `boss_p2_red_venom_domain`). **Không thể đỡ bằng `[Q]`** (`resolveTelegraphParryInteraction` bỏ qua Parry) — né bằng di chuyển `WASD` hoặc **`[Space]` Thân Pháp** (Force-Cancel + `0.28s`/`0.32s` i-frame; `0` `[Shift]` Universal Dash)!

---

## 4. Bảy Đấu Trường Bí Cảnh 3D (`DungeonArenaRuntime.ts`) & `5` Đại Boss Hoàng Kim `[Chỉ Đường]`

1. **7 Đấu Trường Bí Cảnh 3D thực chiến (KHÔNG 1-click sweep / complete):**
   - Toàn bộ 7 Bí Cảnh trong `WUXIA_DUNGEONS_CATALOG` chạy qua máy trạng thái `DungeonArenaRuntime.ts` (`DUNGEON_ARENA_BLUEPRINTS`):
     - Chuỗi 3 giai đoạn bắt buộc: **`wave_1_elites` (`3–5` Tinh Anh) → `wave_2_elites` (`4–5` Tinh Anh) → `wave_3_boss` (Boss 2 Pha, tăng `1.25×..1.40×` sát thương ở `<50%` HP) → `victory`**.
     - Chỉ khi hạ gục Boss Pha 3 (`victory`), hệ thống mới sinh `PendingBattleRewardOffer` để người chơi mở rương bằng **`Thể Lực` (`1× / 2× / 3×`)** và roll xác suất **`25%–35%` rơi Bí Kíp & Tâm Pháp Giang Hồ Tán Tu** (`UNALIGNED_TAN_TU_SCROLL_POOL` — gồm `5` Tâm Pháp Giang Hồ & **độc quyền `5` Bí Kíp Võ Học `Tuyệt/Trấn`**: *Lăng Ba Vi Bộ*, *Mãn Thiên Hoa Vũ*, *Bạo Vũ Lê Hoa Châm*, *Thất Luật Đoạn Hồn Tiêu*, *Bích Hải Triều Sinh Khúc* — `0` bán ở Thương Hội Bạc, chia sẻ nguồn duy nhất cùng Kỳ Ngộ `RQ-LEG-01..05`) ở các Bí Cảnh Tiên Thiên / Tông Sư+ (*Cổ Lò Rèn, Linh Thảo Thâm Cốc, Tụ Bảo Sơn Trang, Võ Lâm Lôi Đài Tuần, Tứ Tượng Đại Boss*).
     - Thua trận hoặc bấm Rút Lui (`retreatDungeonArena`) đưa nhân vật về `previousZoneId` với **`0` Thể Lực bị mất**.
2. **5 Đại Boss Hoàng Kim Thế Giới & Ám Sát Lệnh — `Kim Tuyến Dẫn Lộ` `[Chỉ Đường]` (`[F]`):**
   - `BestiaryBossTab.vue` hiển thị vị trí thật của 5 Đại Boss Hoàng Kim từ `GOLDEN_WORLD_BOSS_LOCATORS` (`wave6WildernessSpawns.ts`):
     1. `boss_gold_metal` (*Kim Mao Sư Vương*, Tiên Thiên) — `sect_tung_son_thieu_lam` `(960, 240)`
     2. `boss_gold_wood` (*Độc Long Miêu Cương*, Đại Tông Sư) — `sect_ngu_doc` `(960, 480)`
     3. `boss_gold_water` (*Bích Ba Giao Chủ*, Tông Sư) — `sect_dao_hoa_dao` `(3180, 480)`
     4. `boss_gold_fire` (*Xích Diễm Pháp Vương*, Tông Sư) — `road_hiem_dia_tay_nam` `(3600, 1680)`
     5. `boss_gold_earth` (*Sơn Nhạc Kim Cang*, Đại Tông Sư) — `sect_vo_dang` `(3060, 180)`
   - Bấm **`[Chỉ Đường]`** đóng bảng, kích hoạt **`Kim Tuyến Dẫn Lộ` (`[F]`)** dẫn đa chặng (bao gồm cả Bến Thuyền nếu đang ở Vân Tê Đảo) tới đúng tọa độ Boss/Mục tiêu Ám Sát Lệnh để giao chiến trực tiếp trên `Ws3dWorldHost` — không còn nút cộng sát thương giả `1500`!
3. **Luật Co-op & `Smart Assist AI` (cho pha Online kế tiếp):**
   - Chế độ Solo + AI giữ HP chuẩn `1.0×` (AI không tính vào BXH tuần). Chế độ `coop_instance` (5/7 Bí Cảnh cho phép) tăng `+65% HP`/đồng đội, kẹp thưởng theo `min(playerRealmId, hostRealmId)` và yêu cầu đóng góp `>= 5%`.
   - **Cấm 100% `equipmentRolls`:** Trang bị chỉ đến từ **Công Tượng**, **Thương Hội NPC** hoặc **Chợ Ký Gửi P2P Online**.
