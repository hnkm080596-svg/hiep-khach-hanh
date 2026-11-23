# Chương #12 — Trang Bị 7 Ô (+ Thú Cưỡi), 12 Bộ Tách Bậc & Bảo Thạch Tinh Gọn

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — bổ sung Ô #7 Thú Cưỡi, tách độc lập 12 Bộ khỏi Bậc trang bị & viết bảng 36 `activeBonuses` 2.5D, **bỏ hoàn toàn `GemCombatRuntime` / 10 Ngọc Ấn**)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/equipment/{EquipmentTypes,EquipmentSlotManager,EquipmentSlotState,EnhanceCurve,EquipmentWash,EquipmentRefine,EquipmentDissolve,EquipmentBag,GemRegistry,EquipmentSystem}.ts`, `src/data/equipment/{equipment,affixes,equipmentSets}.ts`, `src/core/artisan/ArtisanSystem.ts`; **module gỡ bỏ hoàn toàn:** `src/core/talisman/*`, `src/core/formationMaster/*` (`97` file liên đới), **`src/core/equipment/{GemCombatRuntime,GemCombatTypes}.ts` (10 Ngọc Ấn)**; asset mount cũ cần dọn: `game/public/assets/world/mounts/*`

---

## 1. Khung Cốt Lõi Trang Bị: `7` Ô (Thêm Thú Cưỡi), Cường Hóa Theo Ô & Túi `100` Ô

### 1.1. Bảy (`7`) Ô Trang Bị cố định (`EquipmentSlotManager.ts`)
Giữ cấu trúc cường hóa theo ô và chuyển ngữ Võ Lâm, bổ sung **Ô thứ 7: Thú Cưỡi (`mount`)**:
1. `weapon` → **Binh Khí** *(thay Đạo Khí)*
2. `helmet` → **Mũ / Quan Mạo**
3. `armor` → **Giáp / Y Phục**
4. `boots` → **Giày / Hài**
5. `ring` → **Nhẫn**
6. `necklace` → **Ngọc Bội** *(thay Dây Chuyền)*
7. `mount` → **Thú Cưỡi** *(Mới — Tuấn Mã / Thần Câu Võ Lâm)*
   - **Thực trạng asset trên đĩa (`08e321d61`):** `game/public/assets/world/mounts/` hiện chỉ có asset Tiên Hiệp (`thanh-van-phi-kiem` và `thanh-lien-phap-dai.png`), còn vault pilot mới chỉ có model 3D tĩnh `props/horse_02lp/horse_02lp.obj` + `Horse01.wav`.
   - **Cách vận hành:** Khởi đầu hoạt động như trang bị thuần túy cộng **Tốc Độ Di Chuyển (`moveSpeed`)**; khi hoàn thiện sprite 2D cưỡi ngựa 8 hướng chỉ cần gắn `mountVisualId` lên ô này để cưỡi trực quan. **Xóa sạch** Phi Kiếm & Liên Đài (Chương #4).

### 1.2. Nguồn Sở Hữu Trang Bị Tuyệt Đối, Cường Hóa Ô & Túi Đồ
- **Quy tắc tuyệt đối: *"Trang bị chỉ có thể được mua hoặc tạo ra."***
  - **Không có trang bị rơi từ quái vật, Tinh Anh, Boss Thế Giới hay Phó Bản Bí Cảnh** (đồng bộ gỡ bỏ `equipmentRolls` ở Chương #11).
  - Mọi món trang bị (gồm cả đồ Bộ `[2,4,6]` & Thú Cưỡi) chỉ đi qua **3 nguồn hợp pháp**: (1) **Chế tác từ Nghề Thiết Tượng (Kim)** (dùng Phôi hiếm / Bản vẽ Bộ cày được), (2) **Thương Hội NPC / Tiêu Cục**, (3) **Chợ Ký Gửi giữa người chơi** (Chương #14 & #16).
- **Cường hóa gắn vào Ô (`EnhanceCurve.ts`), Tẩy/Tinh/Hòa Luyện (`EquipmentWash`, `EquipmentRefine`, `EquipmentDissolve`):** Giữ nguyên toàn bộ; scale chỉ số nền trang bị `×10` theo bậc để giữ tỷ trọng `40–45%` ngân sách sức mạnh (Chương #10).
- **Túi Trang Bị (`EquipmentBag.ts`):** Giữ trần mềm `EQUIPMENT_BAG_SOFT_CAP = 100`, trần validation `500`, hàng chờ tràn `20`, và **bảo vệ tuyệt đối đồ Bộ theo `instanceId`** (`isSetPieceProtected`).

---

## 2. 12 Bộ Trang Bị Cao Võ Tách Độc Lập Khỏi Bậc (`Decoupled Set × EquipmentTier`)

### 2.1. Quy tắc Tách Độc Lập Bộ × Bậc & Cộng Hưởng Xuyên Bậc (`equipmentSets.ts:1077`)
- **Lưu ý code thật:** `resolveEquippedSets()` nằm trực tiếp tại `game/src/data/equipment/equipmentSets.ts:1077`; `EquipmentSystem.ts:1006-1019` hiện mới chỉ áp `passiveModifiers`, toàn bộ `36` hiệu ứng **`activeBonuses`** chưa từng chạy trong thực chiến.
- **Tách 2 trục hoàn toàn (`Decoupled Set × Tier`):**
  1. Gỡ bỏ trường khóa `realmBand` và nhóm 4 hệ cũ (`sword | spell | body | universal`) trên `EquipmentSetDefinition`.
  2. **Mọi Bộ (`1..12`) đều có thể xuất hiện / rèn ra ở BẤT KỲ Bậc nào (`Hậu Thiên / Tiên Thiên / Tông Sư / Đại Tông Sư`):** Khi Thiết Tượng rèn đồ, **Bậc** quyết định chỉ số phẳng `×10` & dải dòng phụ, còn **Bộ** có thể ra ngẫu nhiên `1/12` (hoặc dùng **Bản Vẽ Bộ** để chốt đúng Bộ mong muốn).
  3. **Cộng hưởng Bộ xuyên Bậc (`Cross-Tier Set Counting`):** Mặc lẫn các món cùng `setId` ở nhiều Bậc khác nhau (ví dụ `3` món *Lăng Ba* Tiên Thiên + `1` món *Lăng Ba* Tông Sư) **vẫn kích hoạt đủ mốc `[4]` *Lăng Ba***, giúp quá trình lên bậc đồ diễn ra mượt mà.

### 2.2. Bảng `12` Bộ Cân Bằng Ngang Sức (`36` Hiệu Ứng `activeBonuses` Chạy Thực Trong 2.5D Realtime)
Toàn bộ `12` Bộ được cân bằng **cùng 1 mặt bằng sức mạnh**, khác nhau ở bản sắc lối chơi, dùng Rating (khớp $K_{\text{zone}}$ Chương #10) và thực thi thật qua `WorldCombatRuntime.ts` theo đồng hồ giây:

| Phong cách | Tên Bộ | Bản sắc | Hiệu ứng `[2]` / `[4]` / `[6]` món (`WorldCombatRuntime.ts`, `seconds`) |
|---|---|---|---|
| **Thân Pháp · Bạo Kích** | **1. Kinh Phong** *(驚風)* | Tốc độ & Quét AoE | `[2]` Trúng đòn `+10%` Tốc Di Chuyển `4s` *(CD 5s)* · `[4]` Bạo kích chém thêm gió `50%` Ngoại Công *(CD 4.5s)* · `[6]` Mỗi `3` lần bạo kích nổ lốc AoE `80%` Ngoại Công + `+12%` Tốc Ra Đòn `4s` *(CD 5s)*. |
| **Thân Pháp · Bạo Kích** | **2. Lăng Ba** *(凌波)* | Né đòn & Phản kích | `[2]` Dùng **Thân Pháp** `+15%` Né Tránh Rating `4s` *(CD 6s)* · `[4]` Đòn đầu sau khi né/Thân Pháp `+15%` Xuyên Giáp & thêm `55%` Ngoại Công *(CD 4.5s)* · `[6]` Bạo kích để lại tàn ảnh đánh bồi sau `0.5s` gây `85%` Ngoại Công *(CD 4.5s)*. |
| **Thân Pháp · Bạo Kích** | **3. Tuyệt Ảnh** *(絕影)* | Dồn sát thương Boss | `[2]` Bạo kích `+12%` Bạo Kích Rating `4s` *(CD 6s)* · `[4]` Bạo kích gây *Liệt Thương* `55%` Ngoại Công trong `3s` *(CD 4.5s)* · `[6]` *Tuyệt Kỹ / Ngộ Kỹ* bạo kích phóng `3` kiếm ảnh khóa 1 mục tiêu (`85%` tổng Ngoại Công) + giảm `1s` hồi Thân Pháp *(CD 5s)*. |
| **Nội Công · Ngũ Hành** | **4. Ngũ Khí** *(五氣)* | Hồi Nội Lực liên tục | `[2]` Tung chiêu chủ động hồi `6%` Nội Lực *(CD 5s)* · `[4]` Đòn mang Ấn Ngũ Hành thêm `50%` Nội Công *(CD 4.5s)* · `[6]` Kích **Phản Ứng Ngũ Hành** hồi `8%` Nội Lực & nổ sóng `80%` Nội Công *(CD 5s)*. |
| **Nội Công · Ngũ Hành** | **5. Hàn Sương** *(寒霜)* | Khống chế & Làm chậm | `[2]` Tung chiêu `+12%` Cường Độ Ấn Rating `4s` *(CD 6s)* · `[4]` Chiêu trúng phóng hàn khí `50%` Nội Công làm chậm `25%` trong `2.5s` *(CD 5s)* · `[6]` Kích Phản Ứng tạo **vùng Hàn Sương** `3s` gây `80%` Nội Công theo nhịp & làm chậm `30%` *(CD 6s)*. |
| **Nội Công · Ngũ Hành** | **6. Âm Dương** *(陰陽)* | Nổ Phản Ứng & Xuyên | `[2]` Xen kẽ chiêu Nội Lực & đánh thường hồi `5%` Nội Lực + `+10%` Nội Công `4s` *(CD 5s)* · `[4]` Kích Phản Ứng `+12%` Xuyên Kháng Ngũ Hành `5s` & thêm `55%` Nội Công *(CD 4.5s)* · `[6]` Mỗi `2` Phản Ứng liên tiếp nổ vòng Âm Dương `85%` Nội Công AoE + khựng `stagger` *(CD 5.5s)*. |
| **Hộ Thể · Phản Chấn** | **7. Huyền Thiết** *(玄鐵)* | Giáp dày & Phản chấn | `[2]` Chịu đòn tạo Hộ Thể `9%` MaxHP `4s` *(CD 7s)* · `[4]` Chịu đòn `+15%` Giáp Rating `4s` *(CD 6s)* · `[6]` Chịu đòn khi có Hộ Thể phản chấn `75%` Ngoại Công + hồi `5%` MaxHP *(CD 5s)*. |
| **Hộ Thể · Phản Chấn** | **8. Bàn Thạch** *(磐石)* | Khiên định kỳ & Nổ | `[2]` Chịu đòn tạo Hộ Thể `9%` MaxHP `4s` *(CD 7s)* · `[4]` Đòn cận chiến nứt đất gây thêm `50%` Ngoại Công & làm chậm `15%` `2s` *(CD 4.5s)* · `[6]` Mỗi `5s` tạo khiên `10%` MaxHP; khi khiên vỡ/hết hạn nổ xung kích `80%` Ngoại Công *(CD 6s)*. |
| **Hộ Thể · Phản Chấn** | **9. Kim Cang** *(金剛)* | Chống sốc & Kháng CC | `[2]` Chịu đòn tạo Hộ Thể `9%` MaxHP + `+12%` Kháng Trạng Thái Rating `4s` *(CD 6.5s)* · `[4]` Khi có Hộ Thể, đòn cận chiến thêm `55%` Ngoại Công phá khiên địch *(CD 4.5s)* · `[6]` Chịu sát thương lớn (`>20%` MaxHP trong `3s`) phản chấn `85%` Ngoại Công AoE + hồi `6%` MaxHP + miễn khống chế `2s` *(CD 8s)*. |
| **Giang Hồ · Toàn Năng** | **10. Du Hiệp** *(遊俠)* | Hồi phục & Bền bỉ | `[2]` Trúng đòn `+8%` Tốc Di Chuyển & `+10%` Chính Xác Rating `4s` *(CD 5s)* · `[4]` Đánh trúng thêm kình lực `50%` Công cao nhất *(Ngoại/Nội, CD 4.5s)* · `[6]` Đánh trúng hồi `5%` MaxHP & truy kích `75%` Công cao nhất *(CD 5s)*. |
| **Giang Hồ · Toàn Năng** | **11. Phá Trận** *(破陣)* | Đọc chiêu & Ngắt Boss | `[2]` Trúng đòn `+10%` Né Tránh Rating & `+8%` Tốc Di Chuyển `4s` *(CD 5.5s)* · `[4]` **Phá Chiêu:** Đánh trúng địch đang tụ chiêu (`telegraph`) gây thêm `65%` Công cao nhất *(CD 4.5s)* · `[6]` Đánh trúng nổ xung kình `80%` Công cao nhất & `+12%` Công tổng `4s` *(CD 5s)*. |
| **Giang Hồ · Toàn Năng** | **12. Càn Khôn** *(乾坤)* | Combo đa chiêu | `[2]` Trúng đòn `+10%` Tốc Ra Đòn & `+10%` Né Tránh Rating `4s` *(CD 5s)* · `[4]` Mỗi `3` kỹ năng/đòn đánh khác nhau nổ *Tứ Tượng Kình* `60%` Công cao nhất *(CD 4.5s)* · `[6]` Tung *Ngộ Kỹ* hoặc đánh trúng sau CD oanh kích AoE `85%` Công cao nhất + hồi `5%` MaxHP & `5%` Nội Lực *(CD 5.5s)*. |

---

## 3. Hệ Bảo Thạch Tinh Gọn: Bỏ `GemCombatRuntime` (10 Ngọc Ấn), Giữ Đúng 2 Tác Dụng Sẵn Có

- **Quyết định cắt gọn (`2026-11-21`):** **Xóa hoàn toàn `GemCombatRuntime.ts`**, **`GemCombatTypes.ts`**, hệ thống chọn `3` Ngọc Ấn chủ lực, Cộng hưởng Ngũ Hành và trường `formationRole` (`Trận Nhãn`) trong `GemRegistry.ts` để tránh chồng chéo lớp hiệu ứng chiến đấu với Bộ Trang Bị, Thiên Phú, Bị Động và Cơ chế Môn Phái.
- **Giữ nguyên 2 tác dụng đã chạy ổn định trên `master` (nối thẳng vào `ArtisanSystem.ts` & `EquipmentSystem.ts`):**
  1. **Trợ Rèn (`forgeEffect` trong `ArtisanSystem.ts`):** Tiêu hao 1 viên Bảo Thạch khi Thiết Tượng rèn để định hướng kết quả (tạo nguồn tiêu thụ vĩnh viễn cho Chợ Ký Gửi giữa Tiêu Sư ↔ Thiết Tượng).
  2. **Khảm lấy Chỉ Số Bản Năng (`resolveEffectiveSocketedGems` trên `6` ô chiến đấu):** Mỗi loại Bảo Thạch chỉ khảm được vào 2 ô chỉ định; khảm trùng nhiều viên cùng loại chỉ tính viên đầu tiên theo thứ tự ưu tiên; nâng nhẹ biên độ và **đổi `hpRegenPerTurn` của Sinh Mạch sang `hpRegenPerSecond`** + scale chỉ số phẳng theo `4` Đại Cảnh `×10`.

| Hành | Tên Bảo Thạch | Ô Khảm (`6` ô) | Tác dụng 1: Trợ Rèn *(đốt khi rèn)* | Tác dụng 2: Khảm Bản Năng *(chỉ số trực tiếp)* |
|---|---|---|---|---|
| **Hỏa** | **Liệt Tâm** | Binh Khí / Nhẫn | Roll phẩm chất 2 lần lấy cao hơn | `+Sát Thương Kỹ Năng %` |
| **Hỏa** | **Huyết Phách** | Binh Khí / Ngọc Bội | `×2` tỉ lệ dòng *Hút Máu / Ngoại Công / MaxHP* | `+Hút Máu %` |
| **Thủy** | **Tụ Hải** | Giáp / Ngọc Bội | `×2` tỉ lệ dòng *Hộ Thể tối đa / Hồi Hộ Thể* | `+Hộ Thể Chân Khí tối đa` *(phẳng `×10`)* |
| **Thủy** | **Tịnh Hồn** | Mũ / Ngọc Bội | `×2` tỉ lệ dòng *Kháng Trạng Thái / Kháng DoT* | `+Kháng Trạng Thái Rating` |
| **Mộc** | **Sinh Mạch** | Giáp / Ngọc Bội | `×2` tỉ lệ dòng *MaxHP / Hồi HP/s / Thể* | `+hpRegenPerSecond` *(đổi từ perTurn)* |
| **Mộc** | **Tật Ảnh** | Giày / Nhẫn | `×2` tỉ lệ dòng *Tốc độ / Né / Chính xác / Mẫn* | `+Né Tránh Rating` *(phẳng `×10`)* |
| **Kim** | **Phá Quân** | Binh Khí / Nhẫn | `×2` tỉ lệ dòng *Bạo kích / ST Bạo / Chính xác / Xuyên* | `+Chính Xác Rating` *(phẳng `×10`)* |
| **Kim** | **Tinh Nhận** | Binh Khí / Nhẫn | Kéo chỉ số chính lên nửa trên (`0.5`) | `+Bạo Kích Rating` |
| **Thổ** | **Trấn Sơn** | Giáp / Mũ | `×2` tỉ lệ dòng *Giáp / Kháng Ngũ Hành / Giảm ST* | `+Giáp Rating` *(phẳng `×10`)* |
| **Thổ** | **Bất Động** | Mũ / Giày | Kéo số dòng phụ lên mức cao hơn (`0.5`) | `+Hộ Thể Chân Khí tối đa` *(phẳng `×10`)* |

---

## 4. Kế Hoạch Xóa Sạch Phù (`Talisman`) & Khắc Trận (`Formation`) (`97` File Liên Đới)

- Audit code thật cho thấy `src/core/talisman/*` và `src/core/formationMaster/*` hiện liên kết qua **97 file `src/`** (`public._check_save_payload` bắt buộc mảng `'talismans'` & `'formations'`, `ArtisanSystem.ts:48-49,405` gọi `FormationEngravingService`, `StatCalculator.ts:16-17` giữ `'formation' | 'talisman'`).
- **Quyết định v2.2:** Gỡ bỏ trọn vẹn 97 điểm neo Phù & Khắc Trận cùng `GemCombatRuntime`, đưa hệ thống trang bị về đúng **4 trụ cột thuần Kiếm Hiệp**: **Cường hóa theo 7 ô + Tẩy/Tinh luyện + Khảm Bảo Thạch 2 tác dụng + Cộng hưởng 12 Bộ tách Bậc `[2, 4, 6]`**.
