# Chương #10 — Pipeline Chiến Đấu 2.5D, Chỉ Số ×10 & Rating K Động, Ngũ Hành

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — khóa Stat Phẳng `×10` + Rating $K_{\text{zone}}$ hàm mũ `×10`, gỡ bỏ `GemCombatRuntime`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/world-combat/{WorldCombatRuntime,WorldCombatHitResolver,WorldCombatDamageAndDeathResolver,WorldSkillDeliverySystem}.ts`, `src/core/combat/{CombatSystem,EntityVitalsSystem,Accuracy,Armor,Resistance,BlockCaps,Endurance,RealmPressure,LeechLimiter,hoTheDamageReduction}.ts`, `src/core/stats/{StatTypes,StatCalculator,StatCap}.ts`, `src/core/buff2/*`, `src/core/reaction/{RealtimeReactionAdapter,ReactionFieldSystem,ReactionDefinition,ReactionBoard}.ts`, `src/data/reaction/ReactionDefinitions.ts`; tàn dư cần dọn: `src/core/battle/turn/*`, `src/game/scenes/CombatScene.ts`, `src/game/scenes/combat/*`, `src/components/game/combat/*`

---

## 1. 100% Thực Chiến 2.5D Thời Gian Thực & Kế Hoạch Gỡ Tàn Dư Turn Battle (`194` file)

- **Một engine chiến đấu duy nhất:** Toàn bộ giao tranh vận hành trên **Thực chiến 2.5D Thời Gian Thực (`WorldCombatRuntime.ts`, `60Hz`)**.
- **Thực trạng ghép nối của tàn dư Turn Battle trên `master` (bắt buộc giải phóng trước khi xóa):**
  - Audit code thật cho thấy **194 file `src/`** và **310 file test** vẫn chạm tới `battle/turn/`, `TurnBattle`, `CombatScene` hoặc `components/game/combat` (cùng các điểm neo ở `App.vue:75,1134`, `GameManager.ts`, `GameManagerTickOps.ts:484-492`, `GameManagerTurnBattleOps.ts`...).
  - **Các kiểu dữ liệu nền dùng chung đang bị nhốt nhầm trong `battle/turn/`:**
    1. `presentation/clock/RafClockSource.ts:1` & `MainProcessClockSource.ts:1` import `ClockSource` từ `core/battle/turn/CombatClock.ts`.
    2. `CombatSystem.ts:12` & `WorldCombatHitResolver.ts:6` import `ActionDamageInfo` / `HitResolveOptions` từ `core/battle/ActionImpactSystem.ts`.
    3. `EntityVitalsSystem` & `ReactionAdapter` import `CombatEntityId` từ `core/battle/contracts/ids.ts`.
  - **Bước chuyển đổi bắt buộc:** Trước khi xóa thư mục `core/battle/turn/*` và `CombatScene.ts`, phải **trích xuất các contract nền (`ClockSource`, `ActionDamageInfo`, `HitResolveOptions`, `CombatEntityId`) lên tầng foundation/combat**, đồng thời **xóa bỏ hoàn toàn `GemCombatRuntime.ts` / `GemCombatTypes.ts`** cùng Turn Battle (chỉ giữ lại chỉ số Bản Năng `resolveEffectiveSocketedGems` — Chương #12). Giữ nguyên lõi `CombatSystem.resolveActionHit()` (`ARCH-005`), `CombatSystem.applyDotDamage()` (`ARCH-004`) và `EntityVitalsSystem.ts` (`ARCH-003`).

---

## 2. Kiến Trúc Chỉ Số Ngũ Căn `10 → 100 → 1,000 → 10,000` (Đã Chốt Phương Án C)

### 2.1. Năm lỗ hổng toán học trên `master` (`StatCalculator.ts:66-265` & `Armor.ts:12-17`) khi scale `×10`
Audit phát hiện nếu nâng Ngũ Căn lên `10,000` ở Đại Tông Sư mà giữ nguyên `StatCalculator.ts` & `Armor.ts` hiện tại:
1. **`attunement` (`Khí`) nổ bậc hai `O(n²)`:** `StatCalculator.ts:246-262` vừa cộng `flat: +5,000` vừa cộng tagged `percent: +1,000%` (`×11`) lên cùng 6 element power → **`+55,000`** sức mạnh nguyên tố!
2. **`intelligence` (`Thần`) tràn ngưỡng tuyệt đối:** `criticalDamage` nhận `+3,000%` (`×31` → `4,650%` ST bạo), `ailmentResistPercent` & `ailmentPotencyPercent` nhận phẳng `+2,000%` (miễn dịch hiệu ứng vĩnh viễn chỉ từ `500 Thần`).
3. **`dexterity` (`Mẫn`):** `criticalRate` dùng `percent: +500%` (`×6` mọi nguồn bạo từ trang bị/kỹ năng), trong khi `accuracyRating` & `evasionRate` đã mở qua `getHitChance()` (`Accuracy.ts:6-16`).
4. **`strength` (`Lực`) phá trần Giáp:** Cho `+4,000` Giáp, nhưng `Armor.ts:12` đặt `ARMOR_K_BASE = 50` (`K = 50..210`) → nhân vật ở trần không mặc giáp vẫn chạm trần `75%` giảm thương!
5. **`vitality` (`Thể`):** Xuất ra **`hpRegenPerTurn`** — chỉ số chết hoàn toàn không có consumer trong `src/core/world-combat/`.

### 2.2. Công thức Kiến Trúc Chỉ Số v2: Tách Đôi "Phẳng ×10" & "Rating Giảm Dần theo $K_{\text{zone}}$ Hàm Mũ ×10"

1. **Nhóm Chỉ Số Phẳng (Flat) — tăng đúng tuyến tính `×10` theo Đại Cảnh, KHÔNG tự nhân `%`:**
   - **Thể (`vitality`):** `+MaxHP` phẳng + **`+hpRegenPerSecond`** phẳng (xóa `hpRegenPerTurn`).
   - **Lực (`strength`):** `+Ngoại Công (might)` phẳng + `+Giáp (ArmorRating / defense)` phẳng.
   - **Khí (`attunement`):** **CHỈ cộng `+Nội Công / Sức Mạnh Ngũ Hành` phẳng** — **XÓA dòng `percentAttributeModifier` (`ATTRIBUTE_ELEMENT_TAG_PERCENT_PER_POINT`)** ở `StatCalculator.ts:254-261` để triệt tiêu nổ bậc hai `O(n²)`.
2. **Ngân sách Sức Mạnh & Vai Trò Tuyệt Đối của Trang Bị (chỉ Mua / Chế Tác — Chương #12):**
   - Chia tỷ trọng công/thủ mục tiêu khoảng: **`40–45%` từ Ngũ Căn + Cảnh Giới**, **`40–45%` từ 7 ô Trang Bị (mua/rèn) + Cường hóa ô + Bảo Thạch + Bộ `[2,4,6]`**, **`15–20%` từ 3 Tâm Pháp + Cây Nút + Minh Ký**.
   - Trang bị 4 Đại Cảnh Giới scale phẳng `×10` tương ứng và giữ độc quyền các dòng cấp cao (*Xuyên Giáp/Kháng, Hút Máu, Hồi Nội Lực, Giảm Hồi Chiêu, Hiệu ứng 12 Bộ & Khảm Bảo Thạch*).
3. **Nhóm Chỉ Số Tỷ Lệ (`%`) — Thống nhất về 1 Công thức Hyperbolic Rating với $K_{\text{zone}}$ Hàm Mũ `×10`:**
   - `Mẫn (dexterity)` sinh `AccuracyRating`, `EvasionRating` (`Accuracy.ts`), và **`CritRating`**; `Thần (intelligence)` sinh **`CritDmgRating`**, **`AilmentResistRating`**, **`AilmentPotencyRating`**; `Lực` + Giáp sinh **`ArmorRating`**.
   - Tất cả đi qua **một đường cong Hyperbolic thống nhất**:

     $$\text{Effect\%} = \text{Cap} \times \frac{\text{Rating}}{\text{Rating} + K_{\text{zone}}}$$

   - **Xóa bỏ bảng `ZONE_AREA_INDEX_BY_ID` gồm `39` entry hardcode** trong `Armor.ts:19-61` (lưu ý `master` đang có 39 entry, không phải 26) và xóa `ARMOR_K_BASE = 50` tuyến tính; thay bằng **`K_zone` đọc động từ metadata khu vực bản đồ mới (Map Studio) và tăng hàm mũ `×10` theo bậc Đại Cảnh của khu vực** (`Hậu Thiên: ×1 → Tiên Thiên: ×10 → Tông Sư: ×100 → Đại Tông Sư: ×1,000`).
   - **Hiệu quả vận hành:** Max Ngũ Căn cùng cảnh giới chỉ đóng góp `~25–35%` của trần `Cap` → ở trần không thể max Giáp/Bạo/Kháng; cao thủ Đại Tông Sư quay về map Hậu Thiên tự nhiên áp chế chuẩn Kim Dung; vừa đột phá lên cảnh giới mới bước sang vùng `K_zone × 10` tự tạo nhu cầu rèn/mua trang bị bậc mới từ **Thiết Tượng & Chợ Ký Gửi**.

---

## 3. Lớp Phòng Thủ, Ngũ Hành, 5 Ấn & Mở Khóa Toàn Bộ 10 Phản Ứng Thời Gian Thực

- **Toàn bộ lớp phòng thủ thực chiến trong `src/core/combat/` (chuyển ngữ Cao Võ):**
  1. **Giáp Ngoại Gia** (`Armor.ts`, trần `75%`, hỗ trợ xuyên giáp từ Nội Khí Hỗn Nguyên *primordial*).
  2. **Hộ Thể Chân Khí** *(Ward)*.
  3. **Kiên Nhẫn** (`Endurance.ts`).
  4. **Nội Lực Hộ Thân** *(Mana Shield)*.
  - Cùng các cơ chế phòng thủ phụ trợ đang hoạt động trên `master`: **Chống Đỡ / Đỡ Đòn (`BlockCaps.ts`)**, **Kháng Ngũ Hành (`Resistance.ts`)**, **Thổ Giáp (`EntityVitalsSystem.ts`)**, **Hộ Thể (`hoTheDamageReduction.ts`)**, *Hút Máu có trần* (`LeechLimiter.ts`) và *Áp Lực Cảnh Giới* (`RealmPressure.ts`).
- **Ngũ Hành, 5 Ấn & 10 Phản Ứng (`clock: 'seconds'`, đường dẫn chuẩn `src/data/reaction/ReactionDefinitions.ts` & `src/core/reaction/ReactionBoard.ts`):**
  - **Mở khóa bắt buộc trên `master`:** Hiện `WorldCombatRuntime.ts:276-288` đang **khóa `allowedRelations: ['sinh', 'khac']` CHỈ cho `pathwayId === 'spell_pathway'`** (tất cả người chơi khác & `WorldCombatHitResolver.ts:195` chỉ dùng được `['khac']` = 5/10 phản ứng!). Phải mở `['sinh', 'khac']` qua hợp đồng Tâm Pháp Chiến Đấu / Bị Động / Trang bị tổng quát cho toàn bộ 10 Phản Ứng (`RealtimeReactionAdapter.ts`, `apply_stagger`, `ReactionFieldSystem.ts`), hoàn toàn không khóa theo `pathwayId`.
  - Sát thương DoT định kỳ tiếp tục tuân thủ tuyệt đối `CombatSystem.applyDotDamage()` (`ARCH-004`).

---

## 4. Quy Tắc Né Tránh 2 Tầng Trong Không Gian 2.5D (Đã Chạy Trên `master`)

- **Xác nhận từ code thật `master`:** Né 2 tầng đã vận hành trực tiếp — đầu tiên Executor / `WorldSkillDeliverySystem` kiểm tra va chạm hình học 2.5D, sau đó gọi `WorldCombatHitResolver.ts:166::resolveHit()` → `CombatSystem.ts:322-324::resolveActionHitCore()` kiểm tra `Accuracy vs Evasion Rating` (`getHitChance()`), ngoại trừ các đòn phản kích đánh dấu `unevadable: true`.
- **Giữ nguyên & Chuẩn hóa Cao Võ:** Không thêm nút Né/Đỡ riêng ngoài 4 ô của Hộp Tâm Pháp Chiến Đấu (lướt/né thuộc ô **Thân Pháp** hoặc di chuyển `WASD`); giữ chặt hợp đồng 2 tầng né cho toàn bộ chiêu thức & PvP thời gian thực.
