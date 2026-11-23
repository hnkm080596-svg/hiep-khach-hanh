# Chương #7 — Lôi Đài Phá Cảnh 2.5D, Phẩm Chất Phá Cảnh & Gỡ Bỏ Vẫn Đạo / Trọng Tu

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21` — **Bỏ hoàn toàn Vẫn Đạo tử vong, Tán Công Trọng Tu & Điểm Trọng Tu**; giữ Lôi Đài Phá Cảnh 2.5D + Phẩm chất + Vô Trang Bị)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/tribulation.md`, `src/core/tribulation/realtime/{TribulationArenaController,TribulationDirector,PhantasmSealQuestions}.ts`, `src/core/tribulation/realtime/chapters/{MindDemonChapterRuntime,FireTemperingChapterRuntime,HeavenlyLightningChapterRuntime}.ts`, `src/core/breakthrough/{FoundationType,GoldenCoreService,GoldenCoreRules,GoldenCoreAdmission}.ts`, `src/core/realm/BreakthroughGate.ts`, `src/composables/world/useWorldTribulationAndArenaBridge.ts`; **module loại bỏ hoàn toàn:** `src/core/tribulation/{VanDaoEngine,FateRiskCalculator,LifeCycleManager}.ts`, `VanDaoPerishedModal.vue`

---

## 1. Lôi Đài Phá Cảnh 2.5D Thời Gian Thực & 2 Lỗi Nối Dây Cần Sửa Trên `master`

Tái sử dụng nền tảng đấu trường 2.5D thời gian thực (`TribulationArenaController.ts` + `TribulationArenaSpatialRenderer.ts`, sân đấu `1000×800px`, mặt đài tròn bán kính `380px`), chuyển ngữ toàn bộ **3 pha thực chiến liên hoàn** sang **Cao Võ Kiếm Hiệp** *(gỡ bỏ yếu tố Thiên Lôi Tu Tiên)*:

| Pha thực chiến | Runtime trên `master` | Thiết kế Cao Võ mới | Cơ chế tương tác |
|---|---|---|---|
| **Pha I** | `MindDemonChapterRuntime.ts` | **Tâm Ma / Tẩu Hỏa Nhập Ma** | Giao chiến Chân Ngã Tâm Ma, dùng ấn quyết **`M1 / M2 / M3`** phá giải Hư Ảnh Tham / Sân / Si. |
| **Pha II** | `FireTemperingChapterRuntime.ts` | **Nội Hỏa Phản Phệ / Chước Thân** | Né vành nội hỏa thu hẹp & Cương Phong, đứng vào điểm hội tụ khí bấm **`[Space]`** nạp Hộ Thuẫn / ổn định kinh mạch. |
| **Pha III** | Thay `HeavenlyLightningChapterRuntime.ts` | **Khiêu Chiến Hư Ảnh Tông Sư / Cấm Địa Hộ Pháp** | Kiếm khí / chưởng lực khóa mục tiêu & vùng oanh tạc; khép lại bằng canh nhịp **`[Space]`** đỡ chiêu tối hậu và đóng đại ấn **`PHÁ CẢNH`** *(hoặc **`PHÁ CỰC`**)*. |

### Hai Lỗi Kỹ Thuật Thực Tế Phát Hiện Khi Audit `master` (Bắt Buộc Sửa Trong Đợt 2)
1. **`TribulationPlayerSkillPort` đang bị truyền `null` (`TribulationDirector.ts:427,708`):** Hiện tại trên `master`, `TribulationDirector` khởi tạo `new TribulationArenaController()` với **`skillRunner: null`** — người chơi vào Lôi Đài thật chỉ có WASD + `[Space]` + `M1/M2/M3`, hoàn toàn **không tung được bộ 4 chiêu Tâm Pháp Chiến Đấu**! Bắt buộc nối `TribulationPlayerSkillPort` vào bộ 4 Executor thực chiến.
2. **Mất tọa độ trở về khi F5 giữa trận (`useWorldTribulationAndArenaBridge.ts:178`):** `savedOverworldAnchor` đang lưu bằng biến `let` trong RAM JS, khác với Bí Cảnh đã lưu `activeArenaAnchor` vào save. Phải đưa `savedOverworldAnchor` vào cấu trúc save bền vững.

---

## 2. Gỡ Bỏ Hoàn Toàn Hệ Thống Vẫn Đạo Tử Vong, Phế Công Trọng Tu & Tán Công

- **Quyết định chốt dứt khoát (`2026-11-21`):** Không triển khai cơ chế chết vĩnh viễn / xóa nhân vật / cày lại từ đầu (`Vẫn Đạo` – `Phế Công Trọng Tu` – `Chủ Động Tán Công` – `Điểm Trọng Tu`).
- **Quy tắc mới khi khiêu chiến Lôi Đài Phá Cảnh:**
  - **Thắng Lôi Đài:** Đột phá thành công sang Đại Cảnh Giới mới (hoặc hoàn tất Thí Luyện Cực Cảnh).
  - **Thua Lôi Đài:** Nhân vật **KHÔNG bị chết, KHÔNG mất đồ, KHÔNG bị reset cảnh giới hay bất kỳ tiến trình nào**; tự động đưa về vị trí `savedOverworldAnchor` ngoài thế giới để rèn lại Ngũ Căn, trang bị, Tâm Pháp rồi khiêu chiến lại miễn phí.
- **Dọn sạch di sản Vẫn Đạo trên `master`:** Gỡ bỏ hoàn toàn `VanDaoEngine.ts`, `FateRiskCalculator.ts`, `LifeCycleManager.ts`, `VanDaoPerishedModal.vue`, cờ `PERISHED` (`guardGameplayAction`), bảng `DaoTichRecord`, chứng từ `CotLinhSettlementReceipt` và nhánh `shatteredThroughTurn` (cả ở `GoldenCoreRules.ts` lẫn `StatCap.ts:68-76`).

---

## 3. Phẩm Chất Phá Cảnh, Chế Độ Vô Trang Bị & Cổng Lôi Đài (`BreakthroughGate.ts`)

### 3.1. Phân bậc Phẩm chất Phá Cảnh & Chế độ Vô Trang Bị (`equipmentSuppressed = true`)
- Giữ cơ chế đánh giá phẩm chất đột phá theo mức tích lũy thực tế (Luyện Thể, Kỳ Kinh Bát Mạch, Thiên tài địa bảo / Đan dược...), chuyển ngữ sang Võ Lâm: ***Phàm Phẩm → Huyền Phẩm → Địa Phẩm → Thiên Phẩm / Vô Song***.
- Giữ chế độ thử thách khắc nghiệt **9 đợt liên hoàn phong ấn toàn bộ ngoại trang bị (`equipmentSuppressed = true`)** có checkpoint bền cho nhánh Cực Cảnh / thử thách đỉnh cao — thuần túy để thử thách bản lĩnh võ học và mở thưởng danh hiệu/phẩm chất phá cảnh cao nhất *(nếu thua cũng chỉ lui về rèn tiếp, không xóa nhân vật)*.
- **Điều chỉnh `GoldenCoreRules.ts:282-336`:** Gỡ bỏ điều kiện phụ thuộc bộ kỹ năng `skillSet` Lv5 cố định cũ (vì Tâm Pháp Chiến Đấu đã linh hoạt theo Chương #8) và gỡ bỏ các nhánh `shatter / toaiDan` gắn Trọng Tu.

### 3.2. Cổng vào Lôi Đài (`BreakthroughGate.ts`): Chỉ xét đủ `Tổng Cảm Ngộ`
- **Tháo gỡ cổng phụ trên `master`:** `BreakthroughGate.ts:189-229` hiện đang khóa `heartMethodDaiVienMan` (cấp 1:1 cũ >= 12), `sectMainline` và `chapterClear` (`qi_refining_abyssal_pool`). Gỡ hết các điều kiện ép buộc này.
- **Điều kiện vào cửa duy nhất:** Chỉ cần **`Tổng Cảm Ngộ` (`totalInsightGained`)** đạt mốc **Tầng `12`** (Phá Cảnh Chuẩn) hoặc **Tầng `13–18`** (Thí Luyện Cực Cảnh). Ai chưa rèn đủ thực lực bước lên Lôi Đài sẽ tự thua bằng thực chiến.

### 3.3. Luật Thể Lực Tuyệt Đối Toàn Game (Kiểu *Where Winds Meet*)
- **Nguyên tắc sắt:** **Thể Lực (`ClaimResourcePool.ts`, hồi đầy `24h`) luôn luôn phải trả về tài nguyên/phần thưởng — KHÔNG thu phí vào cửa và KHÔNG trừ khi thất bại.**
  - **Lôi Đài Phá Cảnh:** Miễn phí **100% Thể Lực**.
  - **Minigame Ngũ Căn (Chương #6):** Chỉ trừ Thể Lực khi kết thúc `'awarded'`.
  - **Bí Cảnh / Tinh Anh / Boss Vùng (Chương #11):** Chỉ trừ Thể Lực tại thời điểm bấm mở thưởng **`1× / 2× / 3×`**.
  - **5 Nghề Ngũ Hành (Chương #14):** **KHÔNG tốn Thể Lực** ở mọi hoạt động khai thác, chế tác, nấu ăn hay áp tiêu.
