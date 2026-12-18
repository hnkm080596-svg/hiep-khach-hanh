# 03 — Trải Nghiệm Người Chơi, `Kim Tuyến Dẫn Lộ`, Thời Tiết Gió, Tuần Tra & Chiến Báo (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat (Wave 37)` (`2026-12-05`) | **Tham chiếu code:** `src/core/world/`, `src/game/ws3d/{ws3dGuidingWind,ws3dGuidingWindNav,ws3dGuidingWindVisuals,ws3dAmbientWindWeather,ws3dAtmosphere}.ts`, `.agents/skills/ws3d-vfx-shader-craft/SKILL.md`, `src/components/world/{WorldPlayerDefeatDock,CombatDefeatReportCard}.vue`, `src/core/world-combat/`, `src/core/cultivation/ProgressionBottleneckAdvisor.ts` | **Liên chương:** [01 — 3 Quỹ Tiêu Hao](./01-core-loop-time-save.md), [02 — Dịch Trạm](./02-world-portals-resources-map.md), [05 — Tâm Pháp](./05-cultivation-realms-heart-methods.md), [19 — Dưỡng Thành](./19-duong-thanh-tale-of-wuxia.md), [20 — Vân Tê Đảo](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Bốn Cụm UX Cốt Lõi & Điều Hướng `v3.3`

### 1.1. `P1` — `Kim Tuyến Dẫn Lộ` (`[F]`) & Thời Tiết Gió Ngẫu Hứng (`Ws3dAmbientWindWeather`) — Không Tự Động Di Chuyển
- Bỏ hoàn toàn `auto-walk` (`move_to_point` bị gỡ bỏ ở `Phase V3.1-0`); người chơi tự điều khiển bằng `WASD` / mũi tên / cần điều khiển nổi (`TouchHudShell`) / khinh công `[3] E` và ngồi nghỉ hồi phục bằng phím **`[Z]`** *(tách hẳn khỏi `[4] R` Tuyệt Kỹ!)*.
- **`Kim Tuyến Dẫn Lộ` (`[F]` / `[Chỉ Đường]` — `Ws3dGuidingWindController` + `ws3dGuidingWindVisuals.ts` + `ws3dGuidingWindNav.ts` — Wave 37):** Xây theo chuẩn kỹ năng `.agents/skills/ws3d-vfx-shader-craft/SKILL.md` (`Ws3dPostPipeline` linear HDR `HalfFloatType`, `UnrealBloomPass(threshold=1.0)`, `samples: 0`, `toneMapped: false`). Giữ lõi A* thuần toán học (`NAV_CLEARANCE_RADIUS_PX = 16`) với **duy nhất `1` mesh (`WS3D_KimTuyenThread` — tuyệt đối `0` cột sáng đích / vòng ấn / beacon / hạt bụi)**, nối **trọn tuyến từ nhân vật tới đích (`<= 180m`)** bằng đường cong **centripetal Catmull-Rom (`alpha = 0.5`, `LUT_SAMPLE_COUNT = 256`, lấy mẫu theo độ dài dây cung)** trên dải `GOLDEN_THREAD_SEGMENTS = 200` (`402` đỉnh, `DynamicDrawUsage`). Sợi mảnh hướng camera (`20.6°`, `hw = clamp(camDist * 0.00135, 0.042, 0.11)`, nâng đầu `0.44m → 0.14m` kẹp `>= max(0.12, hw * 1.35)`) khử răng cưa `fwidth(vUv.y)` giữ ánh kim vàng tinh khiết dịu `< 1.0` (`0.15..0.24`, `AdditiveBlending`) khi nghỉ, kèm **tia xung điện vàng HDR `24fps` bước rời rạc** (`26 m/s`, lõi `1.8..2.4` HDR) chạy tự động mỗi **`5.2s`** và ngay khi gọi `setTarget` / bấm **`[F]`**, cùng **`prunePassedWaypoints` mỗi khung hình** chống giật quay đầu `180°`.
- **Tách riêng Thời Tiết Gió Ngẫu Hứng (`Ws3dAmbientWindWeather` trong `Ws3dAtmosphereController`):** Các dải gió mờ & lá rơi bay ngang thuộc hệ thời tiết môi trường ngoài trời theo từng đợt ngẫu hứng (**`4–6s` đợt gió `4–7` dải gió + `10–16` lá / `25–45s` khoảng lặng**, hướng gió dao động `±6°/45s` quanh `windAngleRad` của bản đồ, khóa cố định `(spawnWx, spawnWz, dirX, dirZ)` lúc sinh để không xoay khi nhân vật đổi hướng, tự ẩn trong nội thất/Bí Cảnh).
- Trọng tài quyền di chuyển (`Single Writer Invariant` trong `src/core/world/`): `SYSTEM_TRANSITION_LOCK (0) > MANUAL_PLAYER_INPUT (1) > EXPLICIT_NAVIGATION (2) > AUTO_SAFE_RETREAT (3) > DEFENSIVE_EVASION_FALLBACK (4) > AUTO_PATROL (5)`.

### 1.2. `P2` — Tuần Tra Săn Nguyên Liệu (`SmartAutoPatrolFSM`)
- Ghim tối đa **3 nguyên liệu** lên HUD, dừng cứng theo `quota_completed`, tách `PAUSED_BY_USER` vs `PAUSED_UNSAFE`.
- Danh mục nguồn nguyên liệu đọc dữ liệu chung cho **6 Lục Nghệ (`0..200`)** và gợi ý riêng nếu nguyên liệu trồng/câu/nuôi tằm được tại **Tiểu Viện Gia Viên 3D** (Ch. #20).

### 1.3. `P3` — Võ Đồ Chỉ Nam, Mặc Nhanh & Bảo Vệ Trang Bị Bộ
- **Giữ vững luật `QI-D6` (Cấm hiển thị 1 con số Lực Chiến tổng).**
- `src/core/cultivation/ProgressionBottleneckAdvisor.ts` (`MAX_BOTTLENECK_RECOMMENDATIONS = 2`) & `QuickEquipEvaluator.ts` hướng dẫn rõ ràng theo `v3.1.1`:
  1. **Tâm Pháp & Võ Kỹ (`XinfaDeck`):**
     - Báo khi mở **Ô Phụ Tâm Pháp mới** chưa lắp, khi bỏ trống **Ô Chủ**, khi có chiêu trên thanh `[1..4][Q]` đang kẹt **Khóa Vũ Khí** hoặc đang chịu **Phạt lệch Hệ Chính `×0.67` (`skill.pianxiangType !== GetMainPianxiang()` và chưa bật `EXCHANGE_PIANXIANG`)**, và gợi ý tinh chỉnh **Điều Khí Kỳ Kinh Bát Mạch** khi sắp chạm mốc `30 / 70 / 130 / 150` hoặc **3 Mốc Điều Hòa**.
  2. **Ba Quỹ Tiêu Hao Độc Lập (`Hoạt Lực 240 / Tinh Lực 240 / Thể Lực 480..840`):**
     - **Quỹ `Hoạt Lực`:** Báo khi vườn/mỏ/tửu phường Tiểu Viện sẵn sàng hoặc sắp đầy `Hoạt Lực` (gợi ý rèn Công Tượng, bào Y/Độc, ủ Tửu Nghệ, gảy Cầm/Kỳ, hoặc chạy Hộ Tiêu PvE).
     - **Quỹ `Tinh Lực`:** Báo khi sắp đầy `Tinh Lực` (gợi ý luyện Chỉ Số Gốc / 6 Tinh Thông / Nhàn Du NPC), nhắc nhẹ khi **Tâm Trạng < 85** (mất thưởng `1.20×`) và cảnh báo đậm khi **Tâm Trạng < 40** (rơi xuống phạt `0.85×`) để uống rượu / gảy đàn / chơi cờ / ăn cá suối hồi lại.
     - **Quỹ `Thể Lực`:** Báo khi sắp đầy `Thể Lực` hoặc có rương `PendingBattleRewardOffer` sắp hết hạn `72h`.
  3. **Nâng cấp khác:** **Cảm Ngộ (`Insight`)** mở cây nút bí kíp / Cảnh Giới Chiêu, nâng cấp **6 Lục Nghệ (`0..200`)**, kết tinh **13 Minh Ký**, khảm **Bảo Thạch 5 Thiên Hướng trên `6` ô chiến đấu** (bỏ ô Thú Cưỡi) và cường hóa **7 Ô Trang Bị** (trỏ về Lò Rèn Công Tượng — không dùng `'equipment_hall'`).
- **Bảo vệ Trang Bị Bộ (`EquipmentSetProtection`):** Khóa phân giải tự động theo `instanceId`.

### 1.4. `P4` — Chiến Báo Hồi Ức (`CombatDefeatTelemetry.ts`)
- Giữ `MAX_TELEMETRY_SKILL_BUCKETS = 32` và `RingBuffer(64)` thu thập `totalDamageTaken`, `telegraphDamageTaken`, `undodgedTelegraphHits`, `outOfManaCastFailures`, `totalCcDurationMs`.
- **Mở rộng `v3.1.1`:** Báo rõ nguyên nhân đánh yếu / thua trận theo công thức *《下一站江湖Ⅰ》*:
  - **Bị Áp Chế Nội Lực** (Nội Lực địch cao hơn mình nhiều → gợi ý luyện Nội Lực Dưỡng Thành hoặc đổi Tâm Pháp).
  - **Bị Kháng Cùng Hệ / Phạt Lệch Hệ Chính (`×0.67` theo `GetMainPianxiang()`)** → gợi ý chỉnh lại Thiên Hướng chính qua Bát Mạch/Tâm Pháp, bật `EXCHANGE_PIANXIANG`, dùng Ngoại Công hoặc Quán Thông Xuyên Phòng.
  - **Cạn MP, hụt `[Q]` Perfect Parry (`0.15s`), hoặc bấm chiêu kẹt Khóa Vũ Khí.**
- Chủ động rút lui (`manual_retreat`) không tính thua trận.
- **Trình bày chiến bại không che nhân vật (`CombatDefeatReportCard.vue` + `WorldPlayerDefeatDock.vue` — Wave 37):** `CombatDefeatReportCard.vue` neo lệch góc phải dưới (`right: 20px; bottom: 96px; width: min(360px, 90%)`, chỉ ẩn khi `isRespawningTransition`) song hành thanh hồi sinh ngang nổi `620px` `WorldPlayerDefeatDock.vue` (`✦ Hồi Phục Điều Tức` & `⛵ Về Vân Tê Đảo`, tự lật lên `top: 92px` nếu nhân vật nằm dưới `ny > 0.66`) để giữ rõ hình hài nhân vật ngã gục mờ `1.0` giữa sân khấu.

---

## 2. Chuẩn Hóa Thuật Ngữ UI (`v3.3`)

| Tên cũ / Tồn dư | Tên chuẩn `v3.3 — Unified Wuxia` |
|---|---|
| *Linh Dẫn Chỉ Lộ* / *Thanh Phong Dẫn Lộ* | **`Kim Tuyến Dẫn Lộ`** (`Ws3dGuidingWindController`, `[F]`, sợi mảnh 1-mesh vàng-điện không beacon) + thời tiết gió riêng **`Ws3dAmbientWindWeather`** |
| *Đạo Đồ Chỉ Nam* | **Võ Đồ Chỉ Nam** |
| *Chiến Báo Đạo Tâm* | **Chiến Báo Hồi Ức** |
| *Điều Tức `[R]`* | **Tọa Thiền / Nghỉ Ngơi `[Z]`** *(tránh đụng `[4] R` Tuyệt Kỹ & **Trà Đạo Chuyển Khí** đổi 3 Quỹ!)* |
| *Ngũ Hành / Lục Nội Tức / 8 Phản Ứng* | **5 Thiên Hướng (`Âm · Nhu · Dương · Cương · Độc`) · 20 Mốc · 3 Điều Hòa · Quán Thông · Áo Nghĩa** |
| *5 Nghề Bách Nghệ + 6 Lục Nghệ cũ* | **6 Lục Nghệ Thống Nhất (`Công Tượng · Y Thuật · Độc Thuật · Tửu Nghệ · Cầm Nghệ · Kỳ Nghệ`)** |
| *Thần Binh Bản Mệnh* | *(Đã loại bỏ — chỉ giữ **13 Minh Ký** độc lập)* |
| *Động Phủ / Nhà Tài Nguyên* | **Tiểu Viện Gia Viên 3D** *(Ch. #20)* |
