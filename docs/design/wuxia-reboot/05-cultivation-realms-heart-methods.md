# 05 — Tu Luyện, Cảnh Giới Tự Động (`300 / 200`), `6` Xuất Thân & Thư Viện DAG `41` Quyển (`14` Tâm Pháp + `27` Bí Kíp) (`v3.4`)

> **Phiên bản:** `v3.4 (Phương Án 2 — Tăng Trưởng Hữu Cơ & Cảnh Giới Tự Động)` | **Tham chiếu code:** `src/data/character/originsCatalog.ts`, `src/core/character/CharacterCreationSystem.ts`, `src/core/stats/SelfCultivatedStats.ts`, `src/data/xinfa/{portedXinfaDataset.json,xinfaCatalogV3.ts,v3MartialSkillsCatalog.ts,v34MartialSkillSpecs.ts}`, `src/core/xinfa/`, `src/core/combat/XinfaPassiveRuntimeV34.ts`, `src/data/shops/starterMerchantCatalog.ts`, `src/components/progression/RealmBreakthroughPanel.vue` | **Liên chương:** [01 — Ba Quỹ & Save Schema v3](./01-core-loop-time-save.md), [04 — UI `Võ Học`, Lục Giác & `41` Bìa Sách](./04-dong-fu-ui-pwa-presentation.md), [06 — Thân Thể & Bát Mạch](./06-body-meridians-ngucan.md), [07 — Cảnh Giới Tự Động & Bỏ Đột Phá](./07-vandao-tribulation-breakthrough.md), [08 — `33` Chiêu Thức, `[Space]` Thân Pháp & `[Q]` Nội Tại](./08-martial-arts-combat-heart-methods.md), [09 — Cây DAG & `6` Xuất Thân](./09-node-tree-hanhdao-talents.md), [10 — Chỉ Số 7 Tầng, Tốc Độ Đánh & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md).

> **Cập Nhật Bất Biến `v3.4` (Tách `14` Tâm Pháp Nội Công vs `27` Bí Kíp Võ Học):**
> - Thư viện DAG thống nhất (`41` quyển / `198` nút / `41` bìa sách Ông Đồ) phân loại rạch ròi theo `manualCategory`:
>   1. **`heart_method` (`14` quyển Tâm Pháp Nội Công):** **CHỈ 14 quyển này** được lắp vào `1 Chủ + 1..3 Phụ` Vận Hành (`100% / 33.3% / 10%` Chu Thiên), chứa `0` chiêu chủ động, `0` `EXCHANGE_PIANXIANG`, và sở hữu **`31` Thiên Phú chiến đấu thời gian thực** (`XinfaPassiveRuntimeV34.ts`): `co_ban_noi_cong`, `4` Thiếu Lâm (`thieu_lam_thien_tong_van_thu` [alias save cũ `thieu_lam_la_han_phuc_ma_cong`], `thieu_lam_kim_chung_trao`, `thieu_lam_cuu_duong_cong`, `thieu_lam_dich_can_kinh`), `4` Võ Đang (`vo_dang_noi_dan_tam_phap`, `vo_dang_cuu_duong_cong`, `vo_dang_thai_cuc_than_cong`, `vo_dang_thuan_duong_vo_cuc`), và `5` Giang Hồ (`giang_ho_thai_huyen_than_cong` T5 Trấn Giang Hồ, `giang_ho_van_doc_chan_kinh`, `giang_ho_huyen_am_tam_phap`, `giang_ho_thien_nhan_quyet`, `giang_ho_than_chieu_cong`).
>   2. **`martial_skill` (`27` quyển Bí Kíp Võ Học):** Không thể lắp vào `XinfaDeck` (`chuThienPerSec = 0`); mỗi quyển mở khóa **1 chiêu thức `Lv 1..5`** (`10` Thiếu Lâm `bk_tl_*`, `7` Võ Đang `bk_vd_*`, `10` Giang Hồ gồm `5` quyển `Võ` bán tại Thương Hội & `5` quyển `Tuyệt/Trấn` độc quyền Rương Bí Cảnh / Kỳ Ngộ) + các nút chỉ số / tinh thông binh khí vĩnh viễn cộng thẳng Tầng 5 (`XinfaDeck.ts`).

---

## 1. Tâm Đắc (`Insight`), `Võ Học` (`combatExp`), Chu Thiên (`100% / 33.3% / 10%`) & Cảnh Giới Tự Động

1. **Quy Luật Nguồn Sinh `Chu Thiên/s` (`v3.4` — Phân Trọng Số Vai Trò & Bắt Buộc Có Chủ Tâm Pháp):**
   - **Nâng Nút Gốc (`Root Node`, `Lv 1..5`) của BẤT KỲ quyển nào trong `14` Tâm Pháp Nội Công (`heart_method`)** sẽ đóng góp `+chuThienPerSec × hệ số cảnh giới (1.00× → 2.00×)` vào tổng tốc độ Chu Thiên theo **3 mức trọng số vai trò (`TalentGraph.ts`):** (`27` quyển `martial_skill` có `chuThienPerSec = 0` và không lắp vào Vận Hành.)
     - **Ô Chủ (`mainScrollId`):** **`100%`** (`1.0`).
     - **Ô Phụ (`subScrollIds`, 1..3 ô):** **`33.3%`** (`1/3`).
     - **Tâm Pháp đã học nhưng chưa đeo (`rootLevel >= 1`):** **`10%`** (`0.1`) — chỉ mất nếu **`Tán Công`** quyển đó.
   - **Điều kiện vận công bắt buộc:** Nhân vật **BẮT BUỘC phải đang trang bị một Tâm Pháp Chủ (`mainScrollId !== null`)** để nhận EXP Chu Thiên khi ngồi thiền **online** (tại Vân Tê Đảo hoặc bên trong vùng an toàn `isPositionInSafeRegion` của `safeZoneBounds.ts`) hoặc khi tổng kết **offline (`8h` ở MỌI NƠI)**.
   - Tốc độ tổng tiếp tục nhân với `insightGainMultiplier = 1 + 0.005 × NgộTính (0..200) + chuThienInsightGainPct (Xuất Thân)` cộng thêm phần buff `%` Chu Thiên `30m` của **6 Danh Tửu** (tuyệt đối **`0`** thưởng từ `13 Minh Ký`).
   - **Song quỹ `Tâm Đắc` + `Võ Học` (`combatExp`, ấn `vo-hoc.png`):** Thực chiến dã ngoại, 7 Đấu Trường Bí Cảnh 3D và Chương 0 cấp **`Võ Học` (`Kinh Nghiệm Võ Học`)** hiển thị bằng `SlotView` chuẩn trên `BodyPaperDetailsCard.vue` / `TamPhapNodeInspector.vue` và chip góc trên phải `WorldHudHeader.vue` (`hud-currency-combat-exp`), dùng cùng **`Tâm Đắc`** để nâng Nút Võ Kỹ DAG (`Lv 1..5`) và Luyện Thể 4 Chương.
2. **Phần thưởng Chu Thiên & Trần Offline (`8h`):**
   - **Tiểu Chu Thiên (`60s`):** `+5%` | **Đại Chu Thiên (`3,600s`):** `+12%` + telemetry `tinh` (`0` thưởng) | **Hoàn Mỹ Chu Thiên (`28,800s` = `8h`):** `+25%` + kích `cleanPerfectChuThienCount` (nếu là Võ Đang đặt Tâm Pháp hợp lệ ở Ô Chủ và `insightGained > 0`).
   - Trần Offline Chu Thiên duy nhất: **`28,800s` (`8h`)** ở mọi nơi có Chủ Tâm Pháp, tách khỏi `MAX_BACKGROUND_TAB_STEP_SECONDS = 30s` và chu kỳ hồi `24h` của 3 Quỹ.
3. **Thăng Tiến Cảnh Giới Tự Động (`resolveAutomaticRealmTitle` — Bỏ Đột Phá):**
   - Bỏ hoàn toàn nút/nghi lễ Đột Phá và tường trần `60/120/200`. Lục Căn rèn mượt đến trần toàn cục **`300`**, Lục Binh đến **`200`** theo đường cong càng cao tăng càng chậm (Ch. #07).
   - Danh xưng Cảnh Giới (`postnatal → innate → grandmaster → great_grandmaster`) tự động khắc ấn đơn điệu khi công lực chín muồi, phát Truyền Âm không chặn thao tác (tuyệt đối không khóa màn hình).

---

## 2. Sáu Cảnh Giới Tự Động, Trần Toàn Cục (`300 / 200`) & Bộ Khởi Đầu `6` Xuất Thân (`starterKit`)

> **Quy tắc bất biến (`AGENTS.md` §2):** Giữ nguyên 6 Canonical Realm IDs làm **Mốc Danh Xưng Tự Động** (`Hậu Thiên → Tiên Thiên → Tông Sư → Đại Tông Sư`; `Võ Tông / Võ Vương` dormant). Không dùng để chặn stat cap hay khóa Bí Cảnh!

| Thứ tự | Canonical ID | Tên Tiếng Việt | Vai Trò Mốc Công Lực | Điều Kiện Mở Ô Tâm Pháp Phụ (`Self neiLi`) | Trạng thái |
|---:|---|---|---|---|---|
| 1 | `postnatal` | **Hậu Thiên** | Nền nhập môn (`1 Chủ + 1 Phụ` mặc định) | `neiLi >= 0` (`1+1`) | **Live** |
| 2 | `innate` | **Tiên Thiên** | Mốc tự động #2 + mở Ô Phụ 2 ở `neiLi >= 50` | `neiLi >= 50` (`1+2`) | **Live** |
| 3 | `grandmaster` | **Tông Sư** | Mốc tự động #3 (tổng hòa Lục Căn/Luyện Thể/Võ Học) | `neiLi >= 50..129` (`1+2`) | **Live** |
| 4 | `great_grandmaster` | **Đại Tông Sư** | Mốc đỉnh Live + mở Ô Phụ 3 ở `neiLi >= 130` | `neiLi >= 130` (`1+3`, tổng 4 cuốn) | **Live** |
| 5 | `martial_sovereign` | **Võ Tông** | Dư địa sau Đại Tông Sư (trần mở rộng `350/220`) | `1 Chủ + 3 Phụ` | **Dormant** |
| 6 | `martial_monarch` | **Võ Vương** | Dư địa tối thượng (trần mở rộng `400/250`) | `1 Chủ + 3 Phụ` | **Dormant** |

- **Trần thống nhất toàn cục (`CompactRealmCaps.ts`):** Lục Căn `300`, Tinh Thông Vũ Khí & Lục Nghệ `200`, Ngộ Tính `200`, Phúc Duyên `100` — bỏ hẳn tường trung gian `60 / 120 / 200`. Khí Huyết & Nội Lực nền tính mượt theo `genGu` / `neiLi` tự tu (`600 + 0.057×(genGu-20)²`, `120 + 0.0056×(neiLi-25)²`).

- **Khởi tạo `6` Xuất Thân có `starterKit` Hậu Thiên & `12` diện mạo cố định (`originsCatalog.ts` & `CharacterCreationSystem.ts` — chi tiết tại Ch. #09 §3):** Mỗi Xuất Thân cấp sẵn **`+10` Lục Căn cố định + `1` Thiên Phú Xuất Thân + `1` diện mạo `(outfit, hair)` độc nhất theo giới tính + `1` vũ khí Hậu Thiên trang bị ngay + quyển Tâm Pháp Tân Thủ duy nhất `Cơ Bản Nội Công` (`co_ban_noi_cong`, `cbnc_root = 1`) ở Ô Chủ + duy nhất `[1]` chiêu cơ bản độc quyền (`3 MP`, `0s` CD) tự tăng cấp theo số lượt đánh (`0/100/300/900/2700 → Cao Cấp`), `[Space][Q]` trống**. `Thương Hội` tab `'manuals'` bán **DUY NHẤT `Võ`-tier Hậu Thiên (`240–320` Bạc)** gồm `2` Tâm Pháp (*Huyền Âm Tâm Pháp* `320`, *Thiên Nhận Quyết* `300`) và `5` Bí Kíp Võ Học (*Ngự Phong Kiếm Quyết* `280`, *Cuồng Phong Đao Pháp* `320`, *Huyền Âm Tiêu Pháp* `320`, *Truy Hồn Độc Tiêu* `280`, *Kim Nhạn Công* `240`); **`5` Bí Kíp Giang Hồ `Tuyệt/Trấn` (`Lăng Ba Vi Bộ`, `Mãn Thiên Hoa Vũ`, `Bạo Vũ Lê Hoa Châm`, `Thất Luật Đoạn Hồn Tiêu`, `Bích Hải Triều Sinh Khúc`) là ĐỘC QUYỀN Rương Bí Cảnh / Kỳ Ngộ (`RQ-LEG-01..05`), TUYỆT ĐỐI KHÔNG bán ở Thương Hội Bạc**.

---

## 3. Thư Viện DAG Thống Nhất `41` Quyển (`14` Tâm Pháp + `27` Bí Kíp · `198` Nút · `31` Thiên Phú · `41` Bìa Ông Đồ) (`v3.4`)

> **Xóa bỏ / lưu trữ vĩnh viễn:** Đã gỡ bỏ hoàn toàn `Uy Lực Tâm Pháp` (`heartWeiLi` — giữ nguyên `Uy Lực Binh Khí` `weaponWeiLi` và `skills[].weiLi` của Võ Kỹ), `EXCHANGE_PIANXIANG` trên mọi Tâm Pháp, 3 cuộn Tân Thủ cũ & 18 chiêu NPC rời (`archive/archived-starter-scrolls-and-loose-skills.json`), `Shared Passive Pool` lắp tay, Thiên Phú Đột Phá ngẫu nhiên, `Dã Cẩu Quyền`, và **fallback kỹ năng Ngũ Hành `VO_MON_SKILL_BY_SLOT`**.

### 3.1. Năm Cảnh Giới Tâm Pháp (`Lv 1..5`) & Ba Cơ Chế Sạch
- **5 Bậc Cảnh Giới Tâm Pháp (`Lv 5 = ×2`):** `Lv 1` **Sơ Khuy Môn Kính** (`1.00×`) → `Lv 2` **Đăng Đường Nhập Thất** (`1.25×`) → `Lv 3` **Lô Hỏa Thuần Thanh** (`1.50×`) → `Lv 4` **Đăng Phong Tạo Cực** (`1.75×`) → `Lv 5` **Đạo** (`2.00×`).

| Lớp vận hành | Yêu cầu đeo lên `XinfaDeck`? | Quy tắc áp dụng (`v3.4`) |
|---|---|---|
| **1. Nút Gốc (`Root Node` — `Lv 1..5`)** | **Chủ `100%` / Phụ `33.3%` / Đã học `10%`** *(chỉ `heart_method`)* | Nhân `+chuThienPerSec` & chỉ số **`flatHpRegenPerTick` / `flatMpRegenPerTick` mỗi `2s` (cả trong lẫn ngoài giao chiến; bản thân giao chiến tắt hồi cơ bản theo giây)** (`1.00×..1.60×` theo cấp Gốc), làm trần cấp nút con (`node con <= cấp Nút Gốc`). Nút Gốc `Lv 1` miễn phí `0` Tâm Đắc / `10s`; `Lv 2+` dùng `XINFA_BALANCE_CONFIG` (`K_insight = 5`, `K_time = 2`, hệ số nút `1.5×`). |
| **2. Nút Chỉ Số & Nút Võ Kỹ (`Lv 1..5`)** | **Tâm Pháp: Chủ `100%`/Phụ `33.3%`; Bí Kíp Võ Học: cộng vĩnh viễn + lắp tự do** | Nâng `Lv 1..5` theo đếm giờ lĩnh ngộ (`K_insight = 5`, `K_time = 2`, hệ số nút: Chỉ Số `1.0×`, Võ Kỹ `2.0×`, Thiên Phú `2.5×`). Nút Võ Kỹ tốn song quỹ **`Tâm Đắc + 1× Võ Học` (`combatExp`)** và nhân sát thương chiêu `1.00× → 2.00×`. |
| **3. Nút `Thiên Phú Tâm Pháp` (`31` nút `type = 3`, `Lv 1`)** | **BẮT BUỘC đang đeo — `100%` ở CẢ Chủ lẫn Phụ** | Toàn bộ **`31` thiên phú chiến đấu thời gian thực `v3.4`** tự động kích hoạt **`100%`** trên CẢ Ô Chủ lẫn Ô Phụ *(trừ `3` nội tại `MainOnly`: `Tẩy Tủy Bất Hoại`, `Hậu Kỳ Vô Cực`, `Bạch Thủ Thái Huyền`; `0` `EXCHANGE_PIANXIANG`)*, thực thi 60Hz qua `XinfaPassiveRuntimeV34.ts` + `XinfaCombatEffectsV3.ts` + `6 Quán Thông`. |

### 3.2. Vai Trò Khay Vận Công (`XinfaDeck`, tối đa `4` ô `heart_method`) & `0` Sect-Lock
- **Ô 0 — Chủ Tâm Pháp (`mainScrollId`):** `100%` `+chuThienPerSec` & chỉ số nút DAG + `100%` `Thiên Phú Tâm Pháp` (gồm `MainOnly`) + kích `6 Quán Thông` + neo `GetMainPianxiang()` + điều kiện chạy Chu Thiên.
- **Ô 1..3 — Phụ Tâm Pháp (`subScrollIds`):** `33.3%` `+chuThienPerSec` & chỉ số nút DAG + `100%` `Thiên Phú Tâm Pháp` *(trừ `MainOnly`)* + ghép `5 Áo Nghĩa`.
- **Đã học chưa đeo:** `10%` `+chuThienPerSec` (`0%` chỉ số / `0` Thiên Phú). **0 sect-lock trong `Xinfa`:** rời/phản phái không khóa hay xóa bí kíp; chỉ **`Tán Công` (`80%` `netPaidInsight` & `netPaidCombatExp`, ngoài chiến đấu)** mới quên bí kíp.

### 3.3. Danh Mục `41` Quyển Live (`14` Tâm Pháp Nội Công + `27` Bí Kíp Võ Học · `198` Nút DAG · `41` Bìa Sách Ông Đồ)

| Nhóm Nguồn | Số Quyển | Chi Tiết Roster Live (`XINFA_SCROLL_CATALOG_V3` — Chi tiết bảng 31 Thiên Phú & 33 Chiêu Thức tại [08A](./08a-jianghu1-xinfa-skills-complete-port.md)) |
|---|---:|---|
| **1. Tân Thủ (`heart_method`, Phẩm `1`, `+0.45/s`)** | **`1`** | **`co_ban_noi_cong`** (*Cơ Bản Nội Công*, `yang`, `0` chiêu, `2` Thiên Phú: **`Cố Bản Thổ Nạp`** `10 + 1% MaxHP` / `×2` hồi HP ngoài trận & **`Bồi Nguyên Đạo Dẫn`** `6 + 1.5% MaxMP` + `-10%` MP trên `6` chiêu cơ bản Xuất Thân). Cấp sẵn ở Ô Chủ cho cả `6` Xuất Thân. |
| **2. Tâm Pháp Môn Phái (`heart_method`)** | **`8`** | **`4` Thiếu Lâm** (*Thiền Tông Vạn Thụ* [alias `thieu_lam_la_han_phuc_ma_cong`], *Kim Chung Tráo*, *Thiếu Lâm Cửu Dương Công*, *Dịch Cân Kinh*) + **`4` Võ Đang** (*Võ Đang Nội Đan Tâm Pháp*, *Võ Đang Cửu Dương Công*, *Thái Cực Thần Công*, *Thuần Dương Vô Cực Công*). |
| **3. Tâm Pháp Giang Hồ (`heart_method`, `sectId: null`)** | **`5`** | `giang_ho_thai_huyen_than_cong` (*Thái Huyền Kinh*, T5 Cương), `giang_ho_van_doc_chan_kinh` (*Vạn Độc Chân Kinh*, T3 Độc), `giang_ho_huyen_am_tam_phap` (*Huyền Âm Tâm Pháp*, T3 Âm — Thương Hội `320` Bạc), `giang_ho_thien_nhan_quyet` (*Thiên Nhận Quyết*, T3 Nhu — Thương Hội `300` Bạc), `giang_ho_than_chieu_cong` (*Quy Tức · Thần Chiếu Kinh*, T4 Dương). |
| **4. Bí Kíp Võ Học (`martial_skill`, `0` Chu Thiên)** | **`27`** | **`10` Thiếu Lâm (`bk_tl_*`)** (3 Đao · 3 Quyền · 3 Côn · `bk_tl_nhat_vi_do_giang`), **`7` Võ Đang (`bk_vd_*`)** (3 Kiếm · 3 Quyền · `bk_vd_the_van_tung`; chỉ *Thái Cực Kiếm Pháp* & *Thái Cực Quyền* có `[Q]` nội tại), **`10` Giang Hồ** (`5` `Võ` Thương Hội `240–320` Bạc: *Ngự Phong Kiếm Quyết*, *Cuồng Phong Đao Pháp*, *Huyền Âm Tiêu Pháp*, *Truy Hồn Độc Tiêu*, *Kim Nhạn Công*; + `5` `Tuyệt/Trấn` ĐỘC QUYỀN Bí Cảnh/Kỳ Ngộ: *Lăng Ba Vi Bộ*, *Mãn Thiên Hoa Vũ*, *Bạo Vũ Lê Hoa Châm*, *Thất Luật Đoạn Hồn Tiêu*, *Bích Hải Triều Sinh Khúc*). |

---

## 4. Tham Chiếu Hợp Đồng Save Chuẩn (`SAVE_SCHEMA_VERSION = 3`, `20` Slices)

> - **`player` & `unitStatsV3`:** `originId`, `realmId`, `insightCurrent`, `totalInsightGained`, `combatExp` (`Võ Học`), `chuThienRemainderSeconds`, `isCultivatingChuThien`, `layer0BaseStats` (`Lục Căn = 0 + Xuất Thân`, quay ngầm `Ngộ Tính + Phúc Duyên = 10`, trần phẳng `200 / 100`), `layer0WeaponMasteries` (`0`).
> - **`xinfaV3`:** `ownedScrollIds` (trên tập `41` quyển), `xinfaDeck` (`mainScrollId`, `subScrollIds` — chỉ nhận `heart_method`), `scrollGraphsById` (`nodeLevels: Record<NodeId, 0..5>`, `netPaidInsight`, `netPaidCombatExp`), `learnedSkillIds`, `basicSkillCastCountsById` (tiến độ `0/100/300/900/2700` của `6` chiêu cơ bản Xuất Thân), `equippedSkillLoadout` (`slot1`, `slot3`, `slotQ` tự dẫn xuất từ `slot1`; `slot2`/`slot4` dọn về `null`), `unlockedPassiveIds` (trên tập `31` Thiên Phú `v3.4`), `activeLearningJobs (<=2)`. Tự động chuyển đổi save cũ (`starter_*`, `thieu_lam_la_han_phuc_ma_cong`) qua `xinfaLegacyMigration.ts`.
