# 10 — Hệ Chỉ Số 7 Tầng, Tốc Độ Đánh (`attackSpeed`), Liên Kích & Đường Ống Sát Thương 9 Bước (60Hz) (`v3.4`)

> **Phiên bản:** `v3.4 — Full 33 Active Skills, [Space] Thân Pháp & 14 Realtime Heart Methods` | **Tham chiếu code:** `src/core/foundation/pianxiang.ts`, `src/core/stats/UnitStatAssembler.ts`, `src/core/combat/{WuxiaDamagePipeline,EntityVitalsSystem,EnemyStatsV3,XinfaCombatEffectsV3,XinfaPassiveRuntimeV34,CombatTiming,assembledCombatAdapter}.ts`, `src/core/world-combat/{WorldXinfaPassiveHelper,WorldMartialSkillEffectsV34,WorldCombatHitResolver,WorldCombatRuntime,WorldComboSystem,WorldSkillDeliverySystem}.ts`, `src/game/ws3d/{ws3dActorUi,ws3dCelActorInstance}.ts` | **Liên chương:** [05 — `14` Tâm Pháp + `27` Bí Kíp](./05-cultivation-realms-heart-methods.md), [08 — `33` Chiêu Thức, `[Space]` Thân Pháp & `[Q]` Nội Tại](./08-martial-arts-combat-heart-methods.md), [12 — `Chiến Bào Phổ` & Dòng Phụ `attackSpeedPct`](./12-equipment-sets-gems-bag.md).

> **Cập Nhật Bất Biến `v3.4` (`Tốc Độ Đánh`, `Liên Kích` ICD & `14` Tâm Pháp Realtime):**
> - **`Tốc Độ Đánh` (`attackSpeed`):** Nền `100%` (`1.00`), kẹp biên `[60%, 180%]` (**`200%`** khi đặt `Thái Huyền Kinh` làm Chủ Tâm Pháp). `Thân Pháp` (`shenFa` `0..300`) cộng `+0.08%/điểm` (`+24%` tại `300`). Các nguồn khác: dòng phụ `attackSpeedPct` (`legacyStatKey: 'speed'` trên Vũ Khí / Nhẫn / Dây Chuyền), Bộ `Kinh Phong` 2 món (`+10%` Tốc Đánh + `+8%` Di Chuyển), *Hầu Nhi Tửu* (`+10%` Tốc Đánh — đã gỡ bỏ hoàn toàn 4 chỗ bẻ `'speed' → moveSpeedMultiplier`), và Thiên Phú Tâm Pháp. Hàn/Độc gây chậm tối đa `-40%` (miễn khi có `debuffImmune` hoặc `coldPoisonSlowImmune`).
> - **Scale `[Auto]` & Hoạt Ảnh 3D:** `attackSpeed` scale trực tiếp nhịp đánh `[Auto]` (sàn `0.22s`), `attackPoseDurationSec`, `followThroughSec`, `contactDelaySec`, `vfxDelayMs`, `animDurationMs`, khoảng `repeatHitSpec`, và tốc độ phát hoạt ảnh 3D `nextAct.setEffectiveTimeScale(animTimeScale)` (`1.0x` cố định cho `[Thân Pháp]`, `[Q]`, di chuyển, đứng yên, trúng đòn, ngã gục).
> - **`Liên Kích` (`multiHitRate`):** Đòn phụ `×1.5` có hồi nội tại **`1.5s` ICD** (giảm còn **`0.75s`** khi đặt `Thái Huyền Kinh` làm Chủ).
> - **Hiển thị Hiệp Tịch (`CharacterDetailColumn.vue`):** Bổ sung đầy đủ `Tốc Độ Đánh`, `Tỷ Lệ Liên Kích`, `Tỷ Lệ Phản Kích`, `Kháng Bạo Kích`, và `Hồi Nội Lực / Nhịp`; tooltip `[Auto]` hiển thị nhịp đánh thực tế (`s/đòn`).
> - **`EntityVitalsSystem.surviveLethalHit` & Chống Độc Địa Hình:** Mọi tác động `doc_vu` / `poison_ground_zone` đều đi qua Ward + Kháng Độc (`Thanh Phong -18%`, `Thuần Dương -20%`, `Bách Độc -30%`) + `debuffImmune` + cứu tử `Quy Tức Phục Sinh` (`1 HP`, `1.5s` bất tử, đẩy lùi, hồi `30% HP + 35% MP`, `90s` CD).

---

## 1. Nguyên Tắc Cốt Lõi: 1 Bộ Máy Duy Nhất (60Hz Headless, `1 Lượt = 2.0 Giây`)

- Mọi tính toán chỉ số và sát thương chạy **thuần TypeScript trong `src/core/stats/`, `src/core/combat/` và `src/core/world-combat/`** ở nhịp **60Hz cố định** (`Rule A2 & A3`).
- **Xóa bỏ 100% di sản & mã chết (`v3.2`):** Xóa sạch `Ngũ Hành`, `HyperbolicRating`, `$K_{\text{zone}}$`, `10/8 Phản Ứng` (`src/core/reaction/**`), `DualSealAffixRunner.ts`, `Accuracy.ts`, `CombatHitPipeline.resolveActionHit` cũ, `Ward`, `EarthArmor`, `Endurance`, `ManaShield`, `Tẩu Hỏa tự trừ máu`.
- **Quy đổi Turn-Based → Real-Time 60Hz:** Mọi hiệu ứng nhịp lượt của *《下一站江湖Ⅰ》* chạy bằng chu kỳ **`1 lượt = 2.0 giây`** trên `GameClock` (`WorldTimedStatusSystem.ts`, tích lũy pha liên tục khi refresh `< 2.0s`).
- **Khóa Build Trong Trận & `[Z]` An Toàn (`safeZoneBounds.ts`):** Khi `inCombat === true`, cấm mọi thay đổi chỉ số nền/build (chỉ cho phép buff tạm thời, thức ăn và đan dược/độc dược); `[Z]` Điều Tức chỉ mở khi đứng bên trong vùng an toàn `isPositionInSafeRegion(zoneId, pos)`.
- **Quyền ghi sinh lực duy nhất (`EntityVitalsSystem.ts`):** Mọi thay đổi `currentHp / currentMp / currentWard / alive` — kể cả phản chấn `phan_chan`, xung độc AoE `doc_vu`, và chia sát thương đồng bộ **`EntityVitalsSystem.applySharedGroupDamage`** (7 đệ tử *Chân Võ Thất Tiệt Trận* chia `1/7` sát thương) — đều phải đi qua `EntityVitalsSystem` (`tests/architecture/vitalsWriteAuthority.test.ts`).

---

## 2. Hệ Thống Chỉ Số 7 Tầng (`UnitStatAssembler` & `ReCalcAttValues` — `v3.2`)

### 2.1. Khởi Điểm `Lục Căn = 0 + 6 Xuất Thân`, Trần Con Từng Tầng & `13 Minh Ký = 0` L6

> **Luật Khởi Tạo & Kẹp Trần (`v3.2`):**
> 1. **Khởi tạo nhân vật sạch (`#14 & A8`):** Nền **`Lục Căn = 0 / 0 / 0 / 0 / 0 / 0`** (`tiLi, shenFa, genGu, neiLi, zhiJue, jingJue = 0`) + điểm `Lục Căn` cố định của **`6 Xuất Thân`** + `1` Bị Động Xuất Thân; quay ngầm sau tạo **`Ngộ Tính + Phúc Duyên = 10`** (`0` UI tung lại, `0` toast; biên toàn game **`0..200`** / **`0..100`**); **`Lục Binh = 0`**; **`Ngũ Tính = 0`**.
> 2. **Trần con theo Cảnh Giới:** Các tầng nền (`Tầng 0, 1, 2, 5, 6`) kẹp theo trần con bên dưới; tổng ngoài trận kẹp tại **Trần Cảnh Giới (`60 / 120 / 200 / 300`, Dormant `350 / 400`)**.
> 3. **Tầng 3 (Buff / Aura / Đan Dược / Thức Ăn tạm trong trận, pass 2):** Được phép vượt trần Cảnh Giới và không lưu vào Save.
> 4. **Tầng 6 (`#19 & A8`):** Chỉ tính **Thiên Phú Xuất Thân** — **`13 Minh Ký` chạy ngầm `100%` silent telemetry phong cách chơi và trả về `0` chỉ số chiến đấu Tầng 6 cũng như `0` mọi thưởng nghề/offline/pity!**

| Cảnh Giới | Trần Tổng | Tầng 0 *(0 + Xuất Thân + Dưỡng Thành + Đan Lục Căn `0/12`)* | Tầng 1 *(Thân Thể 4 Chương)* | Tầng 2 *(6 Ô `Chiến Bào Phổ` + Đá `3→1` + 12 Bộ)* | Tầng 5 *(1 Chủ 100% + 1..3 Phụ 33.3% DAG)* | Tầng 6 *(Xuất Thân; `Minh Ký = 0`)* | Trần Phẳng `Ngộ Tính` | Trần Phẳng `Phúc Duyên` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`postnatal`** (Hậu Thiên) | **`60`** | `16` | `10` | `12` | `20` | `2` | **`200`** | **`100`** |
| **`innate`** (Tiên Thiên) | **`120`** | `32` | `20` | `24` | `40` | `4` | **`200`** | **`100`** |
| **`grandmaster`** (Tông Sư) | **`200`** | `54` | `34` | `40` | `65` | `7` | **`200`** | **`100`** |
| **`great_grandmaster`** (Đại Tông Sư) | **`300`** | `80` | `50` | `60` | `100` | `10` | **`200`** | **`100`** |
| *`martial_sovereign` (Dormant)* | *`350`* | *`95`* | *`58`* | *`70`* | *`115`* | *`12`* | ***`200`*** | ***`100`*** |
| *`martial_monarch` (Dormant)* | *`400`* | *`110`* | *`66`* | *`80`* | *`130`* | *`14`* | ***`200`*** | ***`100`*** |

*(Cột `Trực Giác / Cảnh Giác` cũng khởi đầu từ `0 + Xuất Thân`; phân bổ theo `CompactRealmCaps.ts` tại `300`: `L0 80 + L1 45 + L2 55 + L5 105 + L6 15 = 300`, co dãn cùng tỷ lệ theo Cảnh Giới. **`Ngộ Tính` (`FLAT_WUXING_CAP = 200`) và `Phúc Duyên` (`FLAT_FUYUAN_CAP = 100`) dùng trần phẳng cố định cho MỌI Cảnh Giới!** Phân bổ `5 Thiên Hướng` (`Ngũ Tính`) tại `300`: `L0 = 0`, `L1 Bát Mạch = +32`, `L2 Đá/Ngọc Bội = +15..30`, `L5 Nút DAG Tâm Pháp đang đeo = +110..165`, `L6 = +0..10`. Đan `Lục Căn` vĩnh viễn chế từ `Lò Đan` có trần đời **`0/12`** trong `UnitStatAssembler`.)*

- **Vai trò của `Ngộ Tính` (`wuXing`, trần phẳng `0..200`):** Nhân tốc độ thu **Cảm Ngộ Chu Thiên** (`insightGainMultiplier = 1 + 0.005 × NgộTính + pctTotals.chuThienInsightGainPct`, tối đa `2.0×` từ Ngộ Tính ở `200`, áp dụng cho cả online lẫn offline `8h`), giảm giá mở nút DAG Tâm Pháp (`min(20%, 0.001 × NgộTính)`), mở ô học song song thứ 2 ở `>= 80`, cộng Extra Damage phẳng Bước 3, và mở điều kiện học tuyệt học (`showConditionAttriValue`). Tăng thêm qua Dưỡng Thành & **`Kỳ Bàn` CD `8h`** (ngẫu nhiên `+0..2` `Ngộ Tính`).
- **Vai trò của `Phúc Duyên` (`fuYuan`, trần phẳng `0..100`):** Tăng xác suất **Kỳ Ngộ tự nhiên**, tỉ lệ câu Cá hiếm / Lụa Tuyết & sản lượng phụ thu hoạch (`+0.5% / điểm`, tối đa `+50%` ở `100`) và cộng thưởng tiến độ `legendaryPityScore`.

### 2.2. Công Thức Suy Dẫn Chính Xác (An Toàn Tuyệt Đối Với `Lục Căn = 0` & `Ngũ Tính = 0`)
1. **5 Thiên Hướng kiêm 5 Kháng Nội Công cùng hệ:**
   $$\text{Kháng}_i = \text{Thiên Hướng}_i \quad \forall i \in \{\text{Âm, Nhu, Dương, Cương, Độc}\}$$
2. **Khí Huyết Tối Đa (`HPMAX` — hệ số `× 0.1` khớp `UnitStatAssembler.ts`):**
   $$\text{HP}_{\max} = \text{round}\!\left(\left(\text{HP}_{\text{cơ bản}}(\text{Cảnh Giới}) + \left\lfloor 1.0463 \times \max(0, \text{Căn Cốt})^{2.1747} \times 0.1 \right\rfloor + \text{HP nền}\right) \times (1 + \text{maxHpPct})\right)$$
   *(Mốc chuẩn `HP_cơ bản`: `postnatal 600` | `innate 1,400` | `grandmaster 2,800` | `great_grandmaster 5,000`; Dormant `6,500 / 8,200`.)*
3. **Chân Khí Tối Đa (`MPMAX` — hệ số `× 0.1` khớp `UnitStatAssembler.ts`):**
   $$\text{MP}_{\max} = \text{round}\!\left(\left(\text{MP}_{\text{cơ bản}}(\text{Cảnh Giới}) + \left\lfloor 7.3109 \times \max(0, \text{Nội Lực})^{1.2712} \times 0.1 \right\rfloor + \text{MP nền}\right) \times (1 + \text{maxMpPct})\right)$$
   *(Mốc chuẩn `MP_cơ bản`: `postnatal 120` | `innate 220` | `grandmaster 360` | `great_grandmaster 540`; Dormant `720 / 920`.)*
4. **Hệ Số Nội Phòng Chung (`ATT_NEI_DEFENCE` — áp cho CẢ Nội lẫn Ngoại, sàn cứng `0.25`):**
   $$\text{Hệ số nhận dmg} = \max\!\left(0.25,\; \left(1 - \frac{12 \times 1.14^{0.015 \times \max(0, \text{Căn Cốt})} - 12}{15}\right) \times \left(1 - \text{Nội Phòng cộng thêm \%}\right)\right)$$
   - **`armorPierceFraction` (`Xuyên Giáp`, `#11`):** Được nối trực tiếp từ chiêu thức/buff vào `resolveV3PlayerActionHit`, chỉ khấu trừ phần phòng thủ vượt trên sàn **`0.25`** (tuyệt đối không đẩy hệ số nhận sát thương `> 1.0` và tôn trọng sàn `0.25`).
   - **Trần giảm hao Chân Khí (`[96]`):** Kẹp cứng **`<= 50%`** (`cost >= 0.50 * baseMpCost`).
5. **Di chuyển & Khinh Công (60Hz):** `moveSpeedMultiplier = 1.0 + clamp(Thân Pháp / 600, 0, 0.35) + mountUpgradeBonus` *(từ cấp Ngựa tuyến tính nâng tại `Mã Phu`)*; `Khinh Công += Thân Pháp × 2`.
6. **Cộng Dồn Xác Suất Độc Lập & Đường Cong `Trực/Cảnh` Không Vùng Chết:**
   $$P_{\text{mới}} = 1 - (1 - P_1)(1 - P_2)$$
   - Sàn gốc nhân vật: **`Chính Xác nền = 100%` (`1.00`)**, **`Bạo Kích nền = 5%` (`×1.5`)**, **`Né Tránh nền = 5%`**.
   - **Trực Giác → Bạo Kích:** `clamp(0.0007 * TrựcGiác - 0.007, 0, 0.25)` *(an toàn kẹp `0%` khi `TrựcGiác <= 10`, đạt `+20.3%` tại `300`, `+25.0%` tại `400`)*.
   - **Cảnh Giác → Né Tránh:** `clamp(0.0007 * CảnhGiác - 0.007, 0, 0.25)`.
   - **Ánh xạ chỉ số bổ sung (`v3.4` — `UnitStatAssembler.ts` & `assembledCombatAdapter.ts`):** `attackSpeed` (`1.00`, biên `0.60..1.80` / `2.00` với `Thái Huyền` Chủ; `shenFa * 0.0008`, `attackSpeedPct`, `Kinh Phong`, *Rượu Hầu Nhi* `stat:'speed'`, Tâm Pháp), `counterRate` (trần `0.50`, Bảo Thạch *Tật Ảnh*, *Tĩnh Công Hư Thực*), `multiHitRate` (trần `0.50`, ICD `1.5s` / `0.75s` với `Thái Huyền` Chủ), `neiResistanceIgnorePct` (trần `0.75`, Bộ *Âm Dương [4]*), `regenMpTurnPct` (trần `0.20`, Bảo Thạch *Bất Động*), `critRating × 0.0005 → critRate`.

---

## 3. Đường Ống Sát Thương 9 Bước 1:1 (*DamageCalculateManager* + *Spell*)

### Bước 1–2: Tách Sát Thương Nội Công (`damageType = 0`) vs Ngoại Công (`damageType = 1`)
1. **Sát thương Nội Công** (chiêu mang Thiên Hướng $p \in \{\text{Âm, Nhu, Dương, Cương, Độc}\}$):
   - **Chặn chia `0/0 = NaN` (Bắt buộc với `Ngũ Tính = 0`):** Duyệt 5 Thiên Hướng $i$: nếu $\text{Attr}_i^{\text{ta}} \le 0$ thì **ngắn mạch `Base_i = 0`** (không tính $R_i$!). Khi $\text{Attr}_i^{\text{ta}} > 0$:
     $$\text{Base}_i = 4.7117 \times \left(\text{Attr}_i^{\text{ta}}\right)^{1.2674}, \qquad R_i = \max\!\left(0.15,\; 1 - 0.75 \times \frac{\max(0, \text{Kháng}_i^{\text{địch}})}{\text{Attr}_i^{\text{ta}}}\right)$$
   - **Nhánh bình thường (không bật `EXCHANGE_PIANXIANG`):** Chỉ nhân $R_i$ cho nhánh $\alpha_{i,p} > 0$, KHÔNG nhân $R_i$ cho nhánh nghịch cực ($\alpha_{i,p} < 0$), và **kẹp sàn `>= 0`**:
     $$\text{Sum}_{\text{nội}} = \max\!\left(0,\; \sum_{i : \alpha_{i,p} > 0} \alpha_{i,p} \cdot \text{Base}_i \cdot R_i \;+\; \sum_{i : \alpha_{i,p} < 0} \alpha_{i,p} \cdot \text{Base}_i\right)$$
   - **Nhánh bật `EXCHANGE_PIANXIANG` (`3A`):** Miễn phạt `×0.67` ở Bước 6 VÀ gom tổng sau mũ:
     $$\text{Sum}_{\text{exchange}} = \left(\sum_{i : \text{Attr}_i^{\text{ta}} > 0} \text{Base}_i\right) \times R_p^{\text{eff}} \times 0.85, \quad R_p^{\text{eff}} = \max\!\left(0.15,\; 1 - 0.75 \times \frac{\max(0, \text{Kháng}_p^{\text{địch}})}{\max(1, \sum_i \text{Attr}_i^{\text{ta}})}\right)$$
   - **Ma trận hệ số giao thoa $\alpha_{i,p}$:**

     | Thiên Hướng bản thân ($i$) | Trùng hệ chiêu ($i = p$) | **Nghịch cực (TRỪ SÁT THƯƠNG)** | Khác cực (cộng tương trợ) |
     |---|---|---|---|
     | **Âm** | **`+1.00`** | **`-0.38`** (chiêu Dương) | **`+0.38`** (Nhu / Cương / Độc) |
     | **Nhu** | **`+1.00`** | **`-0.41`** (chiêu Cương) | **`+0.41`** (Âm / Dương / Độc) |
     | **Dương** | **`+1.00`** | **`-0.39`** (chiêu Âm) | **`+0.39`** (Nhu / Cương / Độc) |
     | **Cương** | **`+1.00`** | **`-0.40`** (chiêu Nhu) | **`+0.40`** (Âm / Dương / Độc) |
     | **Độc** | **`+1.00`** | *(Không nghịch hệ nào!)* | **`+0.42`** với MỌI hệ (bách đáp) |

   - Sau đó nhân tỷ lệ chiêu (`baseValue / 10000`) + cộng phẳng (`addValue / 50000`), rồi **`× 0.9`**.
2. **Sát thương Ngoại Công (`0` `Uy Lực Tâm Pháp`, giữ nguyên `Uy Lực Binh Khí` `weaponWeiLi` — Wave 38):**
   $$\text{Base}_{\text{ngoại}} = 2.3558 \times \max(1, \text{Tí Lực hoặc Nội Lực})^{1.2674} + \text{Uy Lực Binh Khí}$$
   $$\text{Dmg}_{\text{ngoại}} = \Big(\big(\text{Base}_{\text{ngoại}} \times (1 + \text{\%Tăng Ngoại} + \text{\%Nhận Ngoại}_{\text{địch}}) + \text{Phẳng Ngoại}\big) \times \text{TỷLệChiêu} + \text{CộngPhẳngChiêu}\Big) \times 0.9$$

### Bước 3–9: Các Lớp Nhân, Phòng Thủ & Tương Tác Thời Gian Thực 60Hz (`WuxiaDamagePipeline.ts` + `XinfaCombatEffectsV3.ts`)
3. **Extra Damage, Nội Phòng Chung (`armorPierceFraction`), Tinh Thông & Hệ Số Nút Võ Kỹ (`Lv 1..5`):**
   - Cộng **Extra Damage phẳng** (`0.5 × Nội Lực + 1.0 × Ngộ Tính`).
   - Nhân **Nội Phòng chung** (`>= 0.25`, đã nối **`armorPierceFraction`** + `armorPenRate` từ `XinfaCombatEffectsV3.ts` / `Guantong`), nhân thưởng **6 Tinh Thông Vũ Khí** cho Ngoại Công (`×(1 + min(0.001 × TinhThông, 0.20))`), và nhân **Cấp Nút Võ Kỹ DAG (`Lv 1..5`)**: **`computeXinfaNodeLevelMultiplier(level) = 1.00 + 0.25 × (level - 1)` → `1.00× / 1.25× / 1.50× / 1.75× / 2.00×`** *(không dùng `1.0322^level` cũ!)*.
4. **Kiểm tra Telegraph Vàng/Đỏ & `[Q]` Phản Đòn Nội Tại → Trúng / Né (`v3.4`):**
   - **Thứ tự bất biến (`0` `[Shift]` Universal Dash):** Khi người chơi lắp `Thái Cực Kiếm Pháp` hoặc `Thái Cực Quyền` ở ô `[1]` (tự dẫn xuất `[Q]`) và bấm khớp cửa sổ **`0.15s`** (cờ `telegraphEmitted` + `targetWindupPct` `0..100%`), `WorldCombatHitResolver.ts` đối chiếu **`resolveTelegraphParryInteraction`** trước Né thụ động:
     - **Telegraph Vàng (`gold_parryable`):** `[Q]` Parry thành công hóa giải đòn, thưởng phá thế (`parryBreakBonus: +80..+120`), tích `Súc Thế` và kích hoạt `EquipmentSetCombatRunner.onParrySuccess` (Bộ *Càn Khôn [6]*).
     - **Telegraph Đỏ (`red_unparryable`):** Đòn không thể đỡ — `[Q]` bị xuyên qua, người chơi tránh đòn bằng di chuyển `WASD` hoặc võ kỹ **`[Space]` Thân Pháp** (Force-Cancel + lái WASD + `0.28s`/`0.32s` i-frame)!
     - Nếu không lắp chiêu `parry`, nút `[Q]` ẩn hoàn toàn trên HUD (**`Zero Basic Guard`**).
   - **Lớp 1 (3D WS3D):** Di chuyển `WASD` & Thân Pháp `[Space]` tránh khỏi vùng telegraph thực (đã gỡ bỏ hoàn toàn phím/lệnh `[Shift]` Dash toàn cục).
   - **Lớp 2 (Né theo Thân Pháp — công thức `10 + stat` chống `log(0)`):** $\text{Né}_{\text{Thân}} = \text{clamp}\!\left(0.1 \times \log_{1.4}\!\left(\frac{10 + \max(0, \text{Thân}_{\text{địch}})}{10 + \max(0, \text{Thân}_{\text{ta}})}\right),\; 0,\; 0.90\right)$; gộp độc lập với `Né gốc`; xác suất trúng $= \max(\text{SànTrúng},\; \text{Chính Xác} - \text{Né}_{\text{tổng}})$ với **`SànTrúng = 10%` PvE / `35%` PvP** (`100%` nếu địch bị `STUN`).
5. **Đỡ Đòn Bị Động (`GE_DANG` vs `PO_ZHAO` — chạy cả khi Auto/Idle):**
   - $P_{\text{đỡ}} = \text{clamp}((\text{ĐỡĐòn}_{\text{địch}} - \text{PháChiêu}_{\text{ta}}) / 10 \times 10\%,\; 0,\; 85\%)$. Đỡ thành công giảm **`40%` riêng phần Ngoại Công** (Nội Công xuyên Đỡ Đòn bị động; chỉ bị chặn `100%` bởi `[Q]` Perfect Parry khi lắp chiêu `parry`!).
6. **Phạt Lệch Hệ Chính (`2A`) & Khắc Chế Một Chiều:**
   - **`GetMainPianxiang()` (`2A`):** Thiên Hướng có tổng điểm cao nhất trong 5 hệ (hòa ưu tiên Chủ Tâm Pháp; bằng `0` thì miễn phạt!).
   - **Phạt Lệch Hệ (`×0.67`):** Nếu `skill.pianxiangType !== GetMainPianxiang()` và không bật `EXCHANGE_PIANXIANG` → **nhân `0.67`**.
   - **Khắc Chế Một Chiều (`Nhu > Cương`, `Dương > Âm`):**
     $$\text{Hệ số khắc chế} = 1.0 + \text{clamp}\!\left(0.45 \times \left(\frac{\max(0, \text{Nội Lực}_{\text{ta}})}{300}\right)^{0.75},\; 0,\; 0.45\right)$$
7. **Bạo Kích Đa Tầng (`AURA_CRITICAL`):** Bốc thăm có trọng số giữa các nguồn bạo kích (`×1.5`, `×1.8`, `×2.3`; hoặc chắc chắn Bạo `>= 1.5×` khi phản kích cùng `Thái Cực Súc Thế` trong `XinfaCombatEffectsV3.ts`), trừ đi `criticalAvoidance` của mục tiêu (`Cảnh Giác × 0.001`, trần `45%`).
8. **Hướng Đánh 3D, `%` Tổng Sát Thương, Liên Kích (`multiHitRate`), Hút Máu & Hộ Thuẫn (`HU_DUN`):**
   - Chính diện `×1.0` | Sườn sau (`90°–135°`) **`×1.1`** | Sau lưng (`>135°`) **`×1.2`**.
   - Hiệu ứng 60Hz `XinfaPassiveRuntimeV34.ts` + `XinfaCombatEffectsV3.ts` (`31 Thiên Phú Tâm Pháp` + `6 Quán Thông`): hồi theo nhịp `2s` **`Cố Bản Thổ Nạp`** (`10 + 1% MaxHP`) & **`Bồi Nguyên Đạo Dẫn`** (`6 + 1.5% MaxMP`), phản chấn `15% / 20%`, `Thái Cực Súc Thế` `+18%×3`, lan `[Auto]` `28%–35%`, `+8%/loại debuff` (tối đa `+24%`), giảm sát thương `Âm/Độc` (`-18% / -20% / -30%`), hồi `25%` MP Quán Thông, phá giáp & kiếm khí `25%`.
   - **Hiệu Ứng Thực Chiến Quái JX1 & Chia Sát Thương Nhóm (`v3.3`):**
     - **`phan_chan` (Phản Chấn):** Đòn cận chiến vào địch mang hào quang `phan_chan` phản ngược `12%` sát thương (và `25%` ở *Thập Bát Đồng Nhân Trận* / `10%` ở *Chân Võ Thất Tiệt Trận*) qua `EntityVitalsSystem`.
     - **`doc_vu` (Độc Vụ):** Địch mang hào quang `doc_vu` phát xung độc AoE mỗi `2.0s` (bán kính `135px`, `0.35×` lực đánh) qua `WorldCombatEnemyHooksHelper.ts` → `EntityVitalsSystem`.
     - **Chia sát thương 7 người (`EntityVitalsSystem.applySharedGroupDamage`):** Khi đánh trúng mục tiêu thuộc nhóm liên kết (*Chân Võ Thất Tiệt Trận*), tổng sát thương được chia đều `Math.max(1, Math.round(totalDamage / living.length))` (tức `1/7` khi cả 7 đệ tử còn sống) và ghi qua `resolveLandedHitAbsorbAndDamage`.
   - **Hiệu Ứng 3D & Cơ Chế Chiêu Thức `v3.4` (`WorldMartialSkillEffectsV34.ts`):** Toàn bộ `33` chiêu thức sống (`6` cơ bản *Cao Cấp*, `23` `[Auto]` Bí Kíp, `4` `[Space]` Thân Pháp) đều đã nối đầy đủ cơ chế thực chiến 60Hz (cắt đòn Force-Cancel, sóng thứ cấp, chặt đạn thù, kích nổ tích tầng & giải buff, giảm sát thương gây ra, hồi HP/MP, ngoại thuẫn qua `EntityVitalsSystem`) và VFX 3D *Wandering Sword / Cổ Long* (`7.41 MB < 7.8 MB`).
   - **Hộ Thuẫn `HU_DUN`:** Trần tổng lá chắn tích lũy `<= 60% MaxHP`.
   - **Hút Máu (`Leech`):** Tính trên sát thương thực sau `HU_DUN`, trần `<= 25%`, nhân trực tiếp `healingEffectiveness` (sàn `10%`).
9. **Áp Chế Nội Lực (Tầng cuối — công thức `10 + stat` & sàn `1` dmg):**
   $$\text{Hệ số áp chế} = 0.795^{\text{clamp}\!\left(\log_{1.28}\!\left(\frac{10 + \max(0, \text{Nội Lực}_{\text{địch}})}{10 + \max(0, \text{Nội Lực}_{\text{ta}})}\right),\; 0,\; 3\right)}$$
   *(Sát thương cuối cùng luôn có sàn **`>= 1`** khi đánh trúng không bị Parry/HU_DUN hấp thụ hết.)*

### Quy Đổi Hiệu Ứng Nhịp Lượt Sang 60Hz (Có ICD Chống Spam — `v3.4`)
- **Liên Kích (`multiHitRate`):** `×1.5`, ICD `1.5s` (`0.75s` khi đặt `Thái Huyền Kinh` làm Chủ) | **Phản Kích (`counterRate`):** ICD `1.5s`, qua `WuxiaDamagePipeline` (không kích khi địch đánh hụt) | **Thập Bộ Nhất Sát:** hạ địch hoặc mỗi `10s` trong trận làm mới hồi chiêu `[3] Thân Pháp` + hồi `20% MaxMP & 10% MaxHP` + `+20%` Tốc Đánh `5s` | **Thái Cực Súc Thế:** mỗi `1.5s` không đánh tích `+18%` (max 3 tầng; `[Q]`/Né nạp ngay 3 tầng).
