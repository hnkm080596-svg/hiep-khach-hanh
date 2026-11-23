# Chương #3 — Trải Nghiệm Người Chơi, Dẫn Lộ Phong Ảnh, Tuần Tra & Chiến Báo

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`2026-11-08-player-experience-and-pathfinding-design.md` v2.1)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/world/MovementArbiter.ts`, `src/core/world/navigation/{NavigationController,WorldNavigationService,WorldZoneGraph,QuestNavigationResolver}.ts`, `src/core/world-combat/{WorldAutoFarmController,CombatDefeatTelemetry}.ts`, `src/core/progression/ProgressionBottleneckAdvisor.ts`, `src/core/equipment/{QuickEquipEvaluator,EquipmentBag}.ts`

---

## 1. Bốn Cụm UX Cốt Lõi & Quyết Định Tái Cấu Trúc

### 1.1. `P1` — Dẫn Lộ Bằng Hiệu Ứng Gió (`Guiding Wind VFX`) — Không Tự Động Di Chuyển
- **Quyết định thiết kế:** Bỏ hoàn toàn cơ chế tự động chạy xuyên bản đồ (`auto-walk` đang hoạt động qua `surfaceNavController` + `WorldMapFastTravelModal.vue:422::navigate-to-point` trên `master`) khi theo dõi nhiệm vụ hoặc điểm mục tiêu. Người chơi tự điều khiển nhân vật hoàn toàn bằng `WASD` / phím mũi tên / cần điều khiển nổi / khinh công.
- **Lõi tính toán đường đi giữ lại từ `master`:**
  - Tiếp tục tái sử dụng toàn bộ tầng tính đường thuần toán học: **`WorldNavigationService.ts`** là owner của thuật toán A* lưới `16px` (`NAV_CLEARANCE_RADIUS_PX = 16`, Minkowski clearance), phối hợp cùng `NavigationController.ts`, `WorldZoneGraph.ts` (`NavigationLink`, làm mới theo `navigationTopologyRevision`) và `QuestNavigationResolver.ts`.
  - Thay vì ép điều khiển nhân vật đi theo path (`worldSystem.movePlayer`), đường dẫn tính ra chỉ cấp chuỗi waypoint tọa độ cho tầng trình diễn vẽ **luồng gió / lá bay / cánh hoa (`GuidingWindVfx`)** thổi dọc theo lối đi hợp lệ tới mục tiêu trong vùng hoặc cổng `'pathway'` kế tiếp.
- **Tích hợp Dịch Trạm (Chương #2):**
  - Đồ thị liên vùng (`ZoneRouteStateNode = { zoneId, arrivalPortalId }`) bắt buộc truyền `fastTravelUnlockedZoneIds` từ **`unlockedRelayStationIds`**: chỉ gợi ý Fast Travel tới các Dịch Trạm đã kích hoạt; với vùng chưa mở Dịch Trạm, `Guiding Wind` dẫn dọc theo các lối đi bộ liên vùng.
- **`MovementArbiter.ts` (`Single Writer Invariant` — chỉnh đúng thứ tự ưu tiên thực tế):**
  - Giữ hợp đồng một nguồn ghi chuyển động duy nhất với thứ bậc ưu tiên thực tế trong `MovementArbiter.ts:22-29`:
    ```text
    SYSTEM_TRANSITION_LOCK (0) > MANUAL_PLAYER_INPUT (1) > EXPLICIT_NAVIGATION (2) > AUTO_SAFE_RETREAT (3) > DEFENSIVE_EVASION_FALLBACK (4) > AUTO_PATROL (5)
    ```
  - Khóa chuyển cảnh hệ thống (`SYSTEM_TRANSITION_LOCK`) luôn chặn trên cùng; ngoài trạng thái khóa chuyển cảnh, **điều khiển tay người chơi (`MANUAL_PLAYER_INPUT`) luôn thắng mọi lệnh tự động** (`AUTO_SAFE_RETREAT`, `DEFENSIVE_EVASION_FALLBACK`, `AUTO_PATROL`).

### 1.2. `P2` — Tuần Tra Săn Nguyên Liệu (`SmartAutoPatrolFSM`)
- **Giữ nguyên thiết kế & lõi trên `master` (khớp `1B` Chương #1):**
  - Giữ `SmartAutoPatrolFSM` trong `WorldAutoFarmController.ts` như trợ lực cày nguyên liệu khi đang mở game (dùng chung A* từ `WorldNavigationService.ts`): ghim tối đa **3 nguyên liệu** lên HUD, có điều kiện dừng cứng `quota_completed`, pha `RETREAT` chấm điểm phơi nhiễm rủi ro dọc đường rút, tách bạch `PAUSED_BY_USER` vs `PAUSED_UNSAFE`.
- **Điểm nối cho đợt làm mới sau:** `MaterialSourceCatalog.ts` và `MaterialSourceAvailability.ts` giữ làm lớp interface trừu tượng, sẽ nạp dữ liệu bản đồ mới (Chương #2) và hệ thống 5 Nghề Ngũ Hành (Chương #14), đồng thời xóa dần phụ thuộc `StageSystem`.

### 1.3. `P3` — Võ Đồ Chỉ Nam, Mặc Nhanh & Khóa Bảo Vệ Trang Bị Bộ
- **Giữ nguyên luật `QI-D6` (Cấm 1 con số Lực Chiến tổng):**
  - Không hiển thị tổng điểm Lực Chiến (Combat Power).
  - `ProgressionBottleneckAdvisor.ts` đánh giá và gợi ý tối đa **`2`** nút thắt cụ thể (`MAX_BOTTLENECK_RECOMMENDATIONS = 2`) cùng `QuickEquipEvaluator.ts` / `QuickEquipToast`.
- **Dọn bỏ nút thắt Động Phủ cũ & cập nhật nguồn mới (`ProgressionBottleneckAdvisor.ts` & `DongFuStage.vue`):**
  - **Lỗi trên `master` cần sửa:** `ProgressionBottleneckAdvisor.ts:15,40-42,181` hiện đang đánh giá `heartMethodRank / heartMethodExpectedRank` (kiểu 1:1 cũ) và trỏ `targetPanel: 'equipment_hall'`; `DongFuStage.vue:434,466` cũng còn route tới `'equipment_hall'`, `'pill_room'`, `'stage_select'`.
  - **Cập nhật v2:** Chuyển đầu vào `ProgressionBottleneckInput` sang **Cảm Ngộ (`insightCurrent` / `totalInsightGained`)**, **Kinh Nghiệm Võ Học (`combatExp`)**, **Kinh Nghiệm Nghề (`professionExp`)**, nhắc nhở khi **Thể Lực (`ClaimResourcePool`)** sắp chạm trần `24h`, tình trạng **Trang bị 7 ô (gồm `mount`) / Bộ / Khảm Ngọc / Cường hóa ô** (trỏ về Lò Rèn / UI Trang Bị thay cho `'equipment_hall'`), và các nút thắt của **3 Tâm Pháp + Môn Phái**.
- **Giữ nguyên Khóa Bảo Vệ Trang Bị Bộ (`EquipmentSetProtection`):**
  - Bảo vệ tuyệt đối theo từng `instanceId` (`setProtectionUnlocked`): không bao giờ tự phân giải đồ Bộ dù túi chạm ngưỡng mềm `100/101` hay trần cứng save validation `500/501`.

### 1.4. `P4` — Chiến Báo Hồi Ức (`CombatDefeatTelemetry.ts`)
- **Giữ nguyên toàn bộ kiến trúc `O(1)` & trường dữ liệu thực tế trên `master`:**
  - Giữ `MAX_TELEMETRY_SKILL_BUCKETS = 32` và `RingBuffer(64)` trong `src/core/world-combat/CombatDefeatTelemetry.ts` với đúng các chỉ số đang thu thập: **`totalDamageTaken`**, **`telegraphDamageTaken`**, **`undodgedTelegraphHits`**, **`outOfManaCastFailures`**, **`totalCcDurationMs`**.
  - Chuẩn hóa điểm bằng chứng trong `[0, 100]` để chỉ ra 4 nhóm nguyên nhân chính/phụ sau khi gục; trường hợp chủ động rút lui khỏi Đấu Trường Bí Cảnh (`DungeonArenaController.ts:933::manual_retreat`) không lập chiến báo thua trận.
  - **Sửa điều hướng UI cũ:** Gỡ toàn bộ đích `'equipment_hall'` trong `CombatDefeatTelemetry.ts:50,331,366`, trỏ về UI Trang Bị / Tâm Pháp / Kỹ Năng Cao Võ mới.

---

## 2. Chuẩn Hóa Thuật Ngữ UI Cho Cụm UX

| Tên cũ (`master`) | Tên mới (`Cao Võ Kiếm Hiệp`) |
|---|---|
| *Linh Dẫn Chỉ Lộ* | **Thanh Phong Dẫn Lộ** *(Wind VFX Guiding)* |
| *Linh Thức Tuần Tra* | **Tuần Tra Săn Nguyên Liệu** |
| *Đạo Đồ Chỉ Nam* | **Võ Đồ Chỉ Nam** |
| *Linh Khí Giám Định* | **Thần Binh Giám Định** *(hoặc Giám Định Trang Bị)* |
| *Chiến Báo Đạo Tâm* | **Chiến Báo Hồi Ức** |
