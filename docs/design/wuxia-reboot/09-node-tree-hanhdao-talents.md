# Chương #9 — Cây Nút Tâm Pháp, Bể Bị Động, Xóa Hành Đạo & Pool `34+1` Thiên Phú 2.5D

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — khóa Pool `34` Thiên Phú đồng trọng số `weight = 1` bỏ phân bậc + Easter Egg `Tư Chất Bình Phàm → Đại Trí Nhược Ngu`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/progression/{NodeSystem,ProgressionNode,HanhDaoSystem}.ts`, `src/data/progression/{HanhDaoNodes,SkillConstellationLayouts}.ts`, `src/data/skill/SkillConstellationLayouts.ts`, `src/components/scenes/skill/SkillSurface.vue`, `src/core/game/GameManagerPersistentEffectOps.ts`, `src/core/combat/CombatSystem.ts`, `src/core/talent/{TalentEffects,TalentEntitlement,TalentReroll}.ts`, `src/data/talent/{Talents,BreakthroughTalentPools}.ts`, `src/data/skill/TalentPassives.ts`, `src/core/technique/HeartMethodSystem.ts`, `src/components/scenes/character/{CharacterSurface,CharacterFidelityScene,CharacterFidelityStats}.vue`

---

## 1. Hợp Nhất Cây Nút Vào Tâm Pháp (`NodeSystem.ts`), Sửa Dual-State & Nối 2.5D

### 1.1. Ba điểm vênh code thật trên `master` cần xử lý đồng bộ
1. **`NodeSystem.ts` hiện CHƯA nối vào 2.5D Skill Set v4.0:**
   - Giao diện `SkillSurface.vue:344-1075` chỉ gọi `gameManager.skillSetOps` (`SkillSetRegistry`), không gọi `NodeSystem` (`purchaseNode`/`upgradeNode`), và đang khóa cứng **`:respec-disabled="true"`** (`SkillSurface.vue:17`).
   - Cả 4 Executor 2.5D (`KiemTuExecutor`, `PhapTuExecutor`, `TheTuExecutor`, `ThaiHuyenExecutor`) chỉ đọc `ctx.skillSetController` và bỏ qua `player.nodeLevels` (`WorldCombatRuntime.ts:781,824` chép vào `pCombat.skillLevels` nhưng không được 2.5D tiêu thụ).
   - Lưu ý có **2 file `SkillConstellationLayouts.ts` song song**: `src/data/progression/SkillConstellationLayouts.ts` (Hán tự Pháp Tu cũ) và `src/data/skill/SkillConstellationLayouts.ts` (`SkillFidelityScene.vue` / `skillUi.ts:62`).
2. **Xung đột song song `player.nodeLevels` vs `heartMethod.techniqueNodeLevels` (`HeartMethodSystem.ts:61`):**
   - Hiện `heartMethod.techniqueNodeLevels: Record<string, Record<string, number>>` tồn tại song song với `player.nodeLevels` (`validatePlayerExtendedSaveShape.ts:434-455`).
   - **Quyết định v2:** **Hợp nhất về một chủ sở hữu duy nhất (Luật A3)**: toàn bộ điểm node của từng Tâm Pháp Chiến Đấu và Tâm Pháp Nghề nằm dưới cây nút của Tâm Pháp đó (`combatTechniqueProgress[id].nodeLevels` / `professionTechniqueProgress[id].nodeLevels`), và hàm tổng hợp `aggregateNodeStatModifiers()` đọc thẳng từ Tâm Pháp đang mang rồi cấp xuống cả 4 Executor 2.5D + `CombatSystem`.

### 1.2. Phân Tách 2 Loại Node & Bể Bị Động Chung Tự Do Phối Ghép
- **Không khóa loại trừ giữa các nhánh:** Trên cây nút của một Tâm Pháp, người chơi được quyền nâng hết toàn bộ nhánh miễn đủ `insightCurrent` và điều kiện nút cha.
- **Mở khóa Tẩy Điểm (`Respec`):** Gỡ `:respec-disabled="true"` ở `SkillSurface.vue:17` bằng luồng respec dùng tài nguyên tẩy điểm phù hợp.

| Loại Node (`NodeKind`) | Bản chất | Cơ chế hiệu lực & Tẩy điểm |
|---|---|---|
| **1. Node Tăng Trực Tiếp** (`Direct Enhancement Node`) | Cộng chỉ số, sát thương, thời gian hiệu lực hoặc biến thể hành vi cho chiêu thức của chính Tâm Pháp đó. | Tự động có hiệu lực khi đang đeo Tâm Pháp đó (truyền thẳng vào Executor 2.5D & `aggregateNodeStatModifiers`). |
| **2. Node Mở Khóa Bị Động** (`Passive Unlock Node`) | Tốn `insightCurrent` để mở khóa một kỹ năng **Bị Động** mới. | Đưa kỹ năng vào **Bể Bị Động chung**; chỉ kích hoạt thực chiến khi lắp vào **`4 + bậc cảnh giới` ô Bị Động** (Chương #8). Nếu tẩy node mở khóa → thu hồi Bị Động và tự tháo khỏi ô lắp. |

---

## 2. Xóa Bỏ Hoàn Toàn `HanhDaoSystem` & Dọn Hook Dư Trong Lõi Giữ Lại

- **Gỡ bỏ hoàn toàn `HanhDaoSystem.ts` và `HanhDaoNodes.ts`** (6 phẩm chất / `Slot A..F` / Thuần Nguyên – Song Lưu – Thâm Nguyên gắn hệ theo lượt cũ); mọi hiệu ứng biến đổi chiêu nếu cần sẽ nằm thành Node hoặc Bị Động trong từng Tâm Pháp Chiến Đấu / Môn Phái (Chương #17).
- **Checklist dọn hook bắt buộc (phát hiện từ audit `08e321d61`):** `HanhDaoSystem` hiện đang móc sâu vào các file **giữ lại** và validator save:
  1. `src/core/combat/CombatSystem.ts:25-29,308,809` — gọi trực tiếp trong **`resolveActionHit()` và `applyDotDamage()`** đang phục vụ 2.5D.
  2. `src/core/game/GameManagerPersistentEffectOps.ts:23,234` (`resolveHanhDaoNodeStatModifiers`).
  3. `src/core/progression/NodeSystem.ts:14-17,251`.
  4. `src/core/battle/turn/TurnBattleSystem.ts:73-78` & `CombatSystemDamageAdapter.ts:91-96` (xóa cùng Turn Battle ở Chương #10).
  5. **6 file validator save** (`saveShapeValidation.ts:96`, `validatePlayerExtendedSaveShape.ts:92-96,805-827`…).

---

## 3. Tách Độc Lập & Thiết Kế Lại Pool `34+1` Thiên Phú Cho 2.5D Realtime (`TalentPassives`)

### 3.1. Thực trạng trên `master` cần sửa
1. **`HeartMethodSystem.ts` & `TalentEntitlement.ts` đang triệt tiêu Thiên Phú:** `TalentEntitlement.ts:146-149,188-190` tự hủy `pendingTalentEntitlement` hễ `player.heartMethod !== undefined`; đồng thời `HeartMethodSystem.ts:259-268,979-1018` ép Thiên Phú thành Phụ Tu Tâm Pháp ghép mảnh `[10, 20, 30]` và ghi đè `player.selectedTalentIds` / `player.talentLevels`.
2. **`TalentReroll.ts` là hệ thống chết giữa game, không phải Reroll đầu game:** Hiện đang thu phí `66,666 Linh Thạch` giữa game, dính vào `TuLinhTranBalance` / `cultivationOvercharge` / `loi_kiep`, và nút `@open-talent-reroll` ở `CharacterFidelityScene.vue:41` không có nguồn phát ở `CharacterFidelityStats.vue`. Đồng thời `CharacterCreationScreen.vue:19-20,83` đang gửi `talentIds: []`.
3. **11 Thiên Phú chiến đấu cũ (`BreakthroughTalentPools.ts:7-119`) đang dùng đồng hồ lượt (`5/6/8/10 lượt`)** và chỉ nối vào `SkillManager` cũ — **0 dòng nối vào `WorldCombatRuntime`**.

### 3.2. Bộ Luật Thiên Phú & Pool `34` Thiên Phú Đồng Trọng Số (`weight = 1`) + `1` Easter Egg (Đã Chốt `2026-11-21`)
- **Luật sở hữu:** Mỗi nhân vật sở hữu tối đa **`4` Thiên Phú** trong Đợt 1 (`1` chọn & reroll tự do tại màn Tạo Nhân Vật `CharacterCreationScreen.vue` đồng bộ RPC `create_character` + `1` chọn từ 3 thẻ khi đột phá lên **Tiên Thiên / Tông Sư / Đại Tông Sư**).
- **Không chia cấp độ / độ hiếm & chung trọng số (`weight = 1`):** Toàn bộ **`34` Thiên Phú** chỉ có **1 bậc cố định duy nhất** (xóa `talentLevels`, mảnh `10/20/30` và bỏ hẳn phân bậc *Phàm/Huyền/Địa/Thiên*), nằm **chung 1 pool với `weight = 1` đồng đều**; khi rút thẻ lúc đột phá Đại Cảnh Giới sẽ ưu tiên xuất hiện `2` Thiên Phú thuộc **Nghề Ngũ Hành đang mang** để tránh roll ra nghề không sử dụng.
- **Triết lý cân bằng ("Không quá mạnh — Không quá yếu"):** Mỗi Thiên Phú tạo giá trị thực dụng ổn định khoảng `~6%–12%` (hoặc 1 tiện ích/nhịp điệu rõ rệt), không phá trần Rating/Crit/Giáp và không nhân đôi thành phẩm phá Chợ Ký Gửi.

#### Nhóm I — Chiến Đấu · Công Kích (`6` Thiên Phú)
| # | Tên Thiên Phú | Tác dụng 2.5D Realtime (`seconds`, `WorldCombatRuntime.ts`) |
|---:|---|---|
| 1 | **Tàng Phong Lộ Mang** *(藏鋒露芒)* | Tăng **`+6%`** Sát Thương Kỹ Năng. |
| 2 | **Khí Xuyên Kim Thạch** *(氣穿金石)* | Đòn trúng tích `1` tầng *Xuyên Kình* (`+2%` Xuyên Giáp/Kháng, tối đa **4 tầng = `+8%`**, duy trì **`8s`**). |
| 3 | **Liên Hoàn Bất Tuyệt** *(連環不絕)* | Sau mỗi **`4` đòn** trực tiếp trúng đích trong `6s`, đòn kế tiếp nhận **`+15%`** Sát Thương Cuối *(ICD `4s`)*. |
| 4 | **Thừa Hư Nhi Nhập** *(乘虛而入)* | Gây thêm **`+12%`** Sát Thương Cuối lên địch đang dính Ấn Ngũ Hành / Khống Chế hoặc HP **`< 35%`**. |
| 5 | **Cô Chú Nhất Trịch** *(孤注一擲)* | *Tuyệt Kỹ & Ngộ Kỹ* tăng **`+14%` ST Bạo** & **`+8%` Bạo Kích Rating**, đổi lại tốn thêm **`+10%` Nội Lực**. |
| 6 | **Tật Phong Sậu Vũ** *(疾風驟雨)* | Hạ gục địch nhận **`+4%`** Tốc Độ Di Chuyển & Ra Đòn (tối đa **3 tầng = `+12%`**, `15s`); trúng đòn mất `1` tầng. |

#### Nhóm II — Chiến Đấu · Phòng Thủ & Thân Pháp (`6` Thiên Phú)
| # | Tên Thiên Phú | Tác dụng 2.5D Realtime (`seconds`, `WorldCombatRuntime.ts`) |
|---:|---|---|
| 7 | **Thiết Cốt Đồng Bì** *(鐵骨銅皮)* | Tăng **`+8%`** Khí Huyết Tối Đa và **`+15%`** hồi HP tự nhiên mỗi giây (`hpRegenPerSecond`). |
| 8 | **Bất Động Như Sơn** *(不動如山)* | Tăng **`+10%`** Hộ Thể Chân Khí tối đa và **`+10%`** Kháng Trạng Thái Rating. |
| 9 | **Đạp Tuyết Vô Ngân** *(踏雪無痕)* | Sau khi né đòn (tầng 2 `Evasion`) hoặc dùng ô **Thân Pháp**, nhận **`+10%`** Né Tránh Rating & **`+8%`** Tốc Độ Di Chuyển trong **`4s`** *(ICD `8s`)*. |
| 10 | **Huyết Chiến Bất Khuất** *(血戰不屈)* | Khi HP dưới **`45%`**, hiệu quả Hút Máu & Hồi Phục nhận vào tăng **`+35%`**. |
| 11 | **Hộ Thể Cương Khí** *(護體罡氣)* | Khi Hộ Thể Chân Khí vỡ, nổ xung chấn quanh thân (`15%` lượng khiên) và giảm **`12%`** sát thương nhận trong **`4s`** *(ICD `12s`)*. |
| 12 | **Bối Thủy Nhất Chiến** *(背水一戰)* | Khi HP `< 35%`, giảm **`12%`** sát thương nhận; khi HP `> 80%`, tăng **`+6%`** sát thương gây ra nhưng nhận thêm **`+4%`** sát thương. |

#### Nhóm III — Tu Luyện · Cảm Ngộ & Nội Gia (`6` Thiên Phú)
| # | Tên Thiên Phú | Tác dụng |
|---:|---|---|
| 13 | **Tâm Như Chỉ Thủy** *(心如止水)* | Tăng **`+8%`** tốc độ nhận `Cảm Ngộ` khi Offline. |
| 14 | **Hải Nạp Bách Xuyên** *(海納百川)* | Tăng **trần tích lũy Offline từ `8 giờ` lên `10 giờ`**. |
| 15 | **Đốn Ngộ Nhất Niệm** *(頓悟一念)* | Khi mở nút trên **Cây Nút Tâm Pháp**, có **`15%`** cơ hội hoàn trả **`50%`** `Cảm Ngộ khả dụng` vừa tiêu. |
| 16 | **Dĩ Chiến Dưỡng Võ** *(以戰養武)* | Tăng **`+12%`** `Kinh Nghiệm Võ Học` (`combatExp`) từ thực chiến Online và thưởng thêm ít `Cảm Ngộ khả dụng` khi hạ Tinh Anh / Boss / Bí Cảnh. |
| 17 | **Hậu Tích Bạt Phát** *(厚積薄發)* | Tầng `1–4` mỗi Đại Cảnh tốc độ `Cảm Ngộ` Offline chậm `-15%`; từ tầng `5–12` tăng dần lên đến **`+18%`**. |
| 18 | **Tẩy Tủy Phạt Mao** *(洗髓伐毛)* | Tăng **`+15%`** tiến độ 4 Chương Luyện Thể & Kỳ Kinh Bát Mạch; tăng **`+10%`** lượng Ngũ Căn từ Minigame *(vẫn dưới trần)*. |

#### Nhóm IV — Giang Hồ · Hành Tẩu & Cơ Duyên (`6` Thiên Phú)
| # | Tên Thiên Phú | Tác dụng |
|---:|---|---|
| 19 | **Bách Nghệ Thông Hiểu** *(百藝通曉)* | Tăng **`+12%`** `Kinh Nghiệm Nghề` (`professionExp`) và rút ngắn **`-10%`** thời gian chờ chín mẻ nghề. |
| 20 | **Tứ Hải Vi Gia** *(四海為家)* | Tăng **`+10%`** Ngân Lượng nhặt từ quái / nhiệm vụ / Bí Cảnh và giảm **`-10%`** giá mua vật phẩm nền tại Thương Hội NPC. |
| 21 | **Xảo Đoạt Thiên Công** *(巧奪天工)* | Khi chế tác (*Kim – Thủy – Hỏa*), có **`12%`** cơ hội không tiêu hao nguyên liệu phụ. |
| 22 | **Ngự Phong Hành Tẩu** *(御風行走)* | Tăng **`+8%`** Tốc Độ Di Chuyển ngoài thế giới 2.5D và tăng **`+15%`** sản lượng từ điểm tài nguyên thường. |
| 23 | **Khí Huyết Phương Cương** *(氣血方剛)* | Tăng **`+10%`** trần tối đa `Thể Lực` (`ClaimResourcePool`) và tăng **`+8%`** tốc độ hồi Thể Lực. |
| 24 | **Nghịch Cảnh Thành Tài** *(逆境成材)* | Hư Ảnh Lôi Đài Phá Cảnh mạnh hơn **`+30%`**, đổi lại mỗi lần vượt Phá Cảnh lên Đại Cảnh Giới mới tăng vĩnh viễn **`+3%` Uy Lực & `+3%` Khí Huyết** *(tối đa `+9%`)*. |

#### Nhóm V — Chuyên Sâu 5 Nghề Ngũ Hành (`10` Thiên Phú — `2` Cái / Nghề)
| # | Nghề | Tên Thiên Phú | Tác dụng đặc thù nghề |
|---:|---|---|---|
| 25 | **Kim · Thiết Tượng** | **Bách Luyện Thành Cương** *(百煉成鋼)* | Khi rèn tại Lò Rèn, nới ngưỡng chỉ số chính thêm **`+5%`** và giảm **`-10%`** Ngân Lượng khi Tẩy / Tinh Luyện. |
| 26 | **Kim · Thiết Tượng** | **Tầm Long Điểm Mạch** *(尋龍點脈)* | Tăng **`+15%`** sản lượng quặng khi thắng minigame nối mạch (`MiningMatch3Engine`) và giảm **`-15%`** thời gian nung phôi. |
| 27 | **Mộc · Lâm Nông** | **Xuân Phong Hóa Vũ** *(春風化雨)* | Rút ngắn **`-15%`** thời gian lớn cây trồng/thảo mộc nền và tăng **`+12%`** tỉ lệ phẩm chất cao khi chăm vườn (`HerbCareMinigame`). |
| 28 | **Mộc · Lâm Nông** | **Cổ Mộc Phùng Xuân** *(古木逢春)* | Khi chặt cây / hái lượm đạt mức Hoàn Hảo, có **`20%`** cơ hội rơi thêm `1` phần gỗ lõi / hạt giống tốt *(không áp dụng mỏ hiếm tranh đoạt)*. |
| 29 | **Thủy · Y Sư** | **Huyền Hồ Tế Thế** *(懸壺濟世)* | Đan Luyện Thể, Khai Mạch và thuốc hồi phục do chính tay bào chế tăng **`+10%`** hiệu lực. |
| 30 | **Thủy · Y Sư** | **Văn Vũ Điều Hòa** *(文武調和)* | Nới rộng vùng xanh canh lửa **`+15%`** trong minigame bào chế (`ManualAlchemySystem`) và giảm **`-15%`** tỉ lệ phế đan ở công thức bậc cao. |
| 31 | **Hỏa · Trù / Tửu Sư** | **Túy Ông Chi Ý** *(醉翁之意)* | Rút ngắn **`-15%`** thời gian ủ Mỹ Tửu và kéo dài **`+20%`** thời gian hiệu lực của buff Đồ Ăn / Mỹ Tửu do mình nấu. |
| 32 | **Hỏa · Trù / Tửu Sư** | **Hỏa Hầu Lô Thuần** *(火候爐純)* | Trong minigame Canh Bếp & Nêm Gia Vị, tăng **`+15%`** xác suất đạt **Tuyệt Phẩm / Dược Thiện** và giảm **`-12%`** củi than tiêu hao. |
| 33 | **Thổ · Tiêu Sư** | **Bình An Bảo Tiêu** *(平安保鏢)* | Tăng **`+15%`** Khí Huyết Xe Tiêu khi áp tiêu Manual trên Quan Đạo và tăng **`+8%`** Tốc Độ Di Chuyển của đoàn tiêu. |
| 34 | **Thổ · Tiêu Sư** | **Lão Mã Thức Đồ** *(老馬識途)* | Giảm **`-20%`** Tiền Cọc Tiêu Cục khi nhận chuyến và rút ngắn **`-12%`** thời gian chuyến gửi tiêu tự động đường vòng. |

#### Easter Egg Ẩn (`1` — Chuyển ngữ thuần Kiếm Hiệp Kim Dung từ `pham_cot`)
- **`Tư Chất Bình Phàm`** *(資質平凡 — tỷ lệ xuất hiện `15%` ở màn tạo nhân vật)*: Giữ nguyên văn mô tả gốc (*"Ngươi sinh ra chính là người bình thường, lớn lên là kẻ bình thường, sau này khả năng vẫn sẽ luôn như vậy ..."*, **`-75%`** tốc độ `Cảm Ngộ` Offline).
- Khi vượt qua **Lôi Đài Phá Cảnh Vô Trang Bị** sẽ lột xác thành **`Đại Trí Nhược Ngu`** *(大智若愚)*: đảo chiều thành **`+25%`** tốc độ `Cảm Ngộ` Offline.
