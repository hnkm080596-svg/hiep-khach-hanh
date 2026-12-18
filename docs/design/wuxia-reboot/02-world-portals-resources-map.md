# 02 — Đại Thế Giới WS3D, Cổng Dịch Chuyển, Dịch Trạm & Sinh Thái Tài Nguyên (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat (Wave 37)` (`2026-12-05`) | **Tham chiếu code:** `src/core/world/WorldTravelSystem.ts`, `src/core/orchestration/{SessionCoordinator,SessionM3Actions}.ts`, `src/composables/useWorldTransitionDirector.ts`, `src/components/fx/WorldZoneTransitionCurtain.vue`, `src/ui/transitions/{burnAwayCurtain,peachBlossomStorm}.ts`, `src/game/ws3d/{ws3dPlayerDissolve,ws3dTravelRespawnVfx}.ts` | **Liên chương:** [02A — Quy hoạch `11` Zone Live & `26` Zone Tổng Thể](./02a-world-towns-routes-topology.md), [03 — `Kim Tuyến Dẫn Lộ` & Gió Thời Tiết](./03-ux-navigation-patrol-telemetry.md), [14 — 6 Lục Nghệ](./14-professions-production-market.md), [19 — Nhàn Du 59 NPC](./19-duong-thanh-tale-of-wuxia.md), [20 — Vân Tê Đảo 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Kiến Trúc Bản Đồ Cao Võ 3D WS3D & Lộ Trình `11` Zone Live → `26` Zone Tổng Thể

1. **Tách rõ phạm vi Đợt 1 (`11` Zone WS3D đã có manifest) vs Quy hoạch Toàn Thế Giới (`26` Zone + `2` Instance đặc biệt):**
   - Gỡ bỏ hoàn toàn 26 bản đồ Tu Tiên legacy và xóa bỏ phụ thuộc `StageSystem` (`completedStageIds`).
   - **Đợt 1 Live (`11` Zone WS3D + `2` Instance 3D):** `3` Thành Trấn (*Thủy Vân `cap 60` · Trung Châu `cap 120` · Ô Nham `cap 300`*), `2` Tuyến Quan Đạo PvE (*Sơ Cấp · Hiểm Địa*), `5` Sơn Môn Môn Phái (*Thiếu Lâm · Võ Đang · Ngũ Độc · Đào Hoa Đảo · Cái Bang*), `1` Vùng Dã Ngoại/Đấu trường mẫu + **`tieu_vien_gia_vien`** (Tiểu Viện Gia Viên 3D) & **`arena_breakthrough_dais`** (Khảo Nghiệm Phá Cảnh 3D), chứa **`59` NPC Nhàn Du** ([Phụ Lục 02A](./02a-world-towns-routes-topology.md)).
   - **Đợt 2 Mở Rộng (`+15` Zone = `26` Zone Tổng Thể):** Bổ sung `2` Thành Trấn (*Lâm An `cap 200` · Tương Dương `200..300`*), `2` Tuyến Quan Đạo PvE (*Trung Cấp · Kinh Sở*), và trọn bộ `10` Vùng Dã Ngoại (`wild_*`) gắn theo 4 bậc Cảnh Giới Live (**`postnatal` 60 · `innate` 120 · `grandmaster` 200 · `great_grandmaster` 300** — bỏ `$K_{\text{zone}}$` cũ).
2. **Nguồn dựng bản đồ:** Trực tiếp từ kho Cổ Long HD-2D / WS3D qua **Map Creation Studio (`tools/map-creation-studio/`, `1.0.0-mcs`)**, **Song-Ming texture pool** & `heightfield.json` (chuẩn tỷ lệ `46.0 × 28.52 px/m`).

---

## 2. Lõi Kỹ Thuật & Quản Lý Tài Nguyên VRAM / Địa Hình

1. **Quản lý RAM/VRAM theo vùng (`Ws3dAssetCache` trong `src/game/ws3d/ws3dAssets.ts`):** Khi chuyển vùng hoặc bước vào **Khảo Nghiệm Phá Cảnh / Tiểu Viện Gia Viên / Bí Cảnh**, chỉ giữ nhân vật chính, võ kỹ đang lắp và VFX dùng chung; giải phóng triệt để mesh nền, occluder, NPC/quái và node tài nguyên vùng cũ.
2. **Đồng bộ màn che chuyển cảnh 2 chế độ & chống khung trắng (`WorldZoneTransitionCurtain.vue` + `useWorldTransitionDirector.ts` — Wave 37):**
   - Thay thế hoàn toàn `<LoadingScreen mode="zone">` bằng màn che 2 chế độ mount có điều kiện (`v-if="active"`): **`burn`** (`burnAwayCurtain.ts`, đốt tro lửa `1150ms` đóng / `#120c0e` giữ tối thiểu `520ms` + `WORLD_EXPLORATION_ZONE_READY_EVENT` / `1150ms` mở) dành riêng cho **Hồi Sinh Chiến Bại & Về Vân Tê Đảo từ Chiến Bại**; **`cloud-blossom`** (`peachBlossomStorm.ts` bão hoa ngà-vàng `780ms/360ms/820ms` + mây `LOGIN_ART.cloud` & hạc bay `LOGIN_ART.crane` `GridSheetSprite`) cho **`Bến Thuyền`, `Trạm Dịch` (liên vùng & cùng vùng) và cổng tự nhiên `'pathway'`**.
   - **Kiến trúc `onCoveredSwap()` trì hoãn:** Mọi biến đổi vùng/hồi sinh của lõi core chỉ thực thi sau khi màn che đạt `100%` kín (`covered`), màn che chỉ mở sau `minHold + WORLD_EXPLORATION_ZONE_READY_EVENT` (kèm nhánh đồng bộ `0`-timer cho headless test & `prefers-reduced-motion`).
3. **Hợp đồng địa hình & liên thông (`heightfield.json` + `WorldZoneGraph.ts`):** Xuất đồng bộ `walkableSurfaces`, `walkableObstacles`, `safeSpawn`, cổng/Dịch Trạm (kiểm tra `unlockStoryFlag` cả trong `traversePortal` lẫn collision!), `59` NPC và node tài nguyên bảo đảm thông đường BFS.
4. **Một nguồn chân lý cho mỏ tài nguyên (`resolveGatherNodeRuntimeState()`):** Tách `resourcePosition` khỏi `interactionPosition` + `interactionRadius` và xoay vòng tất định `habitatSlots`.

---

## 3. Dịch Chuyển Kiểu *Where Winds Meet*, `Dịch Trạm`, `4 Bến Thuyền` & Nghi Thức Ấn/Cột Sáng (`v3.3` Wave 37)

1. **100% Cổng Tự Nhiên (`WorldPortalVisualStyle = 'pathway'`) & Dry-Run Validator thuần (`WorldTravelSystem.ts` / `SessionCoordinator.ts`):** Không có Truyền Tống Trận Tu Tiên (`'formation'`). Toàn bộ điểm vào dịch chuyển kiểm tra trước bằng validator không đột biến trạng thái (`canTraversePortal`, `canFastTravelRelay`, `canTeleportViaBoat`, kiểm tra luôn `isInCombat()` & khóa Hộ Tiêu) trước khi phát VFX.
   - **Cổng tự nhiên `'pathway'`:** Dừng di chuyển (`stop_move`), **không** phát ấn khởi hành (`0` departure seal) → màn che `cloud-blossom` → `onCoveredSwap()` → cột sáng đáp `playHeroArrivalReform('relay')` (`1650ms`) + tái tạo `Feet → Crown`.
2. **Dịch Trạm Giang Hồ (`Relay Station` — Đất Liền, Mở Khóa Thực Địa):** Chỉ mở Fast Travel vào một Dịch Trạm đất liền khi người chơi tự đi bộ tới chạm cột mốc lần đầu (`unlockedRelayStationIds`); không dùng Dịch Trạm đường bộ để vượt biển vào đảo. Khi dịch chuyển (cả liên vùng lẫn cùng vùng), phát **Ấn Khởi Hành 3D `650ms`** (`playHeroDepartureSeal` — vòng ấn vàng-ngọc xoay ngược chiều + cột khí vút lên + `'gl_skill_buff_001'`) → màn che `cloud-blossom` → `onCoveredSwap()` → **Cột Sáng Đáp `1650ms`** (`playHeroArrivalReform('relay')`) + tái tạo nhân vật `Feet → Crown` (`#ffffff`/`#82ebd0`).
3. **Thuyền Chỉ Chạy Giữa Đúng `4 Bến Thuyền` (`#7`):** **`tieu_vien_gia_vien` (Vân Tê Đảo) ↔ `town_gia_hung` (Thủy Vân Trấn) ↔ `sect_dao_hoa_dao` (Đào Hoa Đảo) ↔ `sect_cai_bang` (Cái Bang · Động Đình Đà)**. Toàn bộ `8` bản đồ nội địa / núi rừng còn lại không có bến thuyền — phải tự đi bộ từ bến cảng (hoặc Dịch Trạm đất liền đã mở) — và **bị khóa tạm khi đang áp tải chuyến Hộ Tiêu PvE (`activePveConvoyState !== null`)**. Hành trình Bến Thuyền chạy chung nghi thức `650ms` `playHeroDepartureSeal` → `cloud-blossom` → `playHeroArrivalReform('home' | 'relay')` (`1650ms` + `'fight_curea_001'` / `'bmse_entervillage01'`).
4. **Sơn Môn 3 Phái Đang Khóa (`#6`):** Người chơi vẫn được đi bộ / đi thuyền tham quan bản đồ `sect_ngu_doc`, `sect_dao_hoa_dao`, `sect_cai_bang` bình thường; chỉ khóa thao tác `Bái Nhập` (`"Chưa Mở"`).

---

## 4. Luật Tài Nguyên Bản Đồ `v3.1.1` (`Quỹ Hoạt Lực` & `Solo-First`)

1. **Thu thập chung nuôi đủ `6` Lục Nghệ (`Quỹ 1 — Hoạt Lực`, `0` tốn `Tinh Lực` / `Thể Lực`):**
   - Mọi người chơi khai thác tự do **Khoáng Thạch** (Công Tượng), **Thảo Dược** (Y Thuật), **Độc Thảo** (Độc Thuật), **Gỗ Quý / Đá Cổ / Thư Bạch** (Cầm Nghệ & Kỳ Nghệ), **Nguyên liệu nấu/câu** (Tửu Nghệ) trên Dã Ngoại — **xóa sạch hoàn toàn điều kiện khóa `professionElement` Ngũ Hành trong `SharedResourceWorld.ts`**.
2. **Quản Trị Cooldown Mỏ Theo `WorldMode` (Chống Lách Đổi Chế Độ):**
   - **Trong `WorldMode = 'solo'`:** Dùng `LocalSharedResourceWorld` theo `TimeAuthority` (`world.contestedNodeReadyAtMs`).
   - **Khi chuyển `solo ↔ online_hub`:** Thời gian hồi mỏ hiếm lấy **`max(localReadyAtMs, serverReadyAtMs)`** (trên `online_hub` ưu tiên đồng hồ server), tuyệt đối chặn trò thu hoạch ở Solo rồi bật Online thu hoạch lần 2!
   - **Tiểu Viện Gia Viên 3D (Ch. #20):** Ruộng rau/dược, Ao cá, Sân tằm (cung cấp Tơ Lụa làm dây đàn **Cầm Nghệ** & vải), Bếp/Hầm rượu chạy đồng hồ riêng trên `Hoạt Lực`.
