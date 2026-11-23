# Chương #2 — Đại Thế Giới 2.5D, Cổng Dịch Chuyển, Dịch Trạm & Sinh Thái Tài Nguyên

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — bổ sung quy hoạch `5` Thành Trấn, `10` Dã Ngoại & `4` Tuyến Quan Đạo tại [02a-world-towns-routes-topology.md](./02a-world-towns-routes-topology.md))
- **Baseline đối chiếu:** `master` commit `08e321d61` + Asset Vault Pilot `art-output/asset-vault-pilot-20261118/` (phát triển tại phiên [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5)) + Map Creation Studio R1 (`game/tools/map-creation-studio/`)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{world-exploration-and-combat,world-map}.md`, `src/core/world/{WorldExplorationSystem,WorldZoneGraph,WorldTypes,SharedResourceWorld}.ts`, `src/data/world/{WorldZoneGroundManifest,mortalArcZones,sectRouteZones,GoldenCoreWorldZones}.ts`, `src/game/world/WorldSceneAssetLoader.ts`, `src/components/world/{WorldMapFastTravelModal,WorldZoneMiniatureMap}.vue`, `src/composables/useWorldZoneTransitionCurtain.ts`

---

## 1. Định Hướng Tái Tạo Toàn Bộ Môi Trường Bản Đồ & Nhiệm Vụ Mới

- **Làm mới hoàn toàn môi trường bản đồ:** Không giữ cố định 26 bản đồ Tu Tiên hiện có trên `master` (`9` `mortalArcZones` + `13` `sectRouteZones` + `4` `GoldenCoreWorldZones`), đồng thời **gỡ bỏ 3 khu vực Tiên Tông cũ** (`zone_sect_ngu_uan`, `zone_sect_kiem_tong`, `zone_sect_tran_nhac`) để nhường chỗ cho các **Sơn Môn Môn Phái Kim Dung** được dựng dần từng phái một (Chương #17).
- **Nguồn dựng map mới:** Tái tạo toàn bộ môi trường Thế Giới 2.5D bằng kho asset tại phiên [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5) (`art-output/asset-vault-pilot-20261118/`) kết hợp công cụ **Map Creation Studio R1** đã hợp nhất trên `master` (`game/tools/map-creation-studio/`, mở rộng lên R2/R3 tại Chương #16).
- **Đi cùng hệ thống nhiệm vụ mới:** Thay thế toàn bộ chuỗi cốt truyện và nhiệm vụ khu vực cũ bằng hệ thống nhiệm vụ Cao Võ Kiếm Hiệp mới (Chương #15) và xóa bỏ phụ thuộc mở khóa vùng theo `StageSystem` (`completedStageIds` — Chương #11).
- **Quy hoạch Thành Trấn, Dã Ngoại & Quan Đạo cụ thể:** Toàn bộ sơ đồ **`5` Thành Trấn** (*Gia Hưng, Lạc Dương, Tô Châu, Tương Dương, Hắc Thủy Biên Trấn*), **`10` Vùng Dã Ngoại** theo bậc $K_{\text{zone}}$ và **`4` Tuyến Quan Đạo Áp Tiêu** nối `5` Sơn Môn Ngũ Hành xem tại **[Phụ Lục 02A — 02a-world-towns-routes-topology.md](./02a-world-towns-routes-topology.md)**.

---

## 2. Lõi Kỹ Thuật 2.5D Giữ Lại & Nâng Cấp Từ `master`

1. **Quản lý RAM/VRAM theo vùng (`WorldSceneAssetLoader.ts`):**
   - Trong code thật trên `master`, bộ nạp là **`WorldSceneAssetLifecycleManager.ensureLoaded(...)`** (`WorldSceneAssetLoader.ts:415`).
   - **Điểm cần nâng cấp khi tái tạo bản đồ:** Hiện tại trên `master`, `CORE_RESIDENT_IMAGE_URLS` (`WorldSceneAssetLoader.ts:77-82`) đang giữ vĩnh viễn cả sprite điểm tài nguyên, mảnh nền Lôi Đài và dân làng `VO_DANH_25D_MANIFEST`; đồng thời `evictableUrls` chỉ mới thu hồi mảnh nền, occluder của `zone_a_vong_thien_dan` & `zone_b_thon_vo_danh` (:251-277), prop cũ và chunk đấu trường — **chưa thu hồi (evict) spritesheet NPC và quái vật**.
   - **Yêu cầu chuẩn v2:** Khi chuyển vùng hoặc vào Đấu Trường, chỉ giữ thường trực nhân vật chính 8 hướng + VFX dùng chung; mở rộng `evictableUrls` + `scene.textures.remove(key)` để **giải phóng đúng toàn bộ mảnh nền, occluder tổng quát theo mọi `zoneId`, NPC, quái vật và điểm tài nguyên của vùng cũ** (và xóa hẳn mảng thú cưỡi phi kiếm/liên đài cũ khỏi danh sách resident).
2. **Đồng bộ màn che chuyển cảnh 100% (`WORLD_EXPLORATION_ZONE_READY_EVENT` + `useWorldZoneTransitionCurtain.ts`):**
   - Màn che chỉ mở ra sau khi vùng đích nạp đủ asset và dựng xong frame đầu tiên, triệt tiêu hiện tượng bật màn hình trống hoặc chưa tải xong địa hình.
3. **Hợp đồng địa hình đi bộ & kiểm tra liên thông (`WorldZoneGroundManifest.ts` & `isZonePointBlocked`):**
   - Mọi bản đồ mới xuất từ Map Creation Studio phải cung cấp đúng schema thực tế của `WorldZoneGroundManifest.ts:57-58`: **`walkableSurfaces`** và **`walkableObstacles`** (kèm `actorFoot` / `plannerFoot`), `safeSpawn`, tọa độ cổng / Dịch Trạm và điểm tương tác thỏa mãn kiểm tra va chạm chân (`isZonePointBlocked(zone, x, y, 14) === false`) và thông đường BFS từ `safeSpawn`.
4. **Một nguồn chân lý cho tài nguyên trên bản đồ (`resolveGatherNodeRuntimeState()` trong `WorldExplorationSystem.ts:321`):**
   - Tách bạch `resourcePosition` (vị trí đặt sprite trên vách đá/mép suối/gốc cây) khỏi `interactionPosition` + `interactionRadius` (chỗ nhân vật đứng tương tác trong vùng đi được).
   - Xoay vòng vị trí sinh thái `habitatSlots` tất định qua `gatherNodeGenerations` (không lặp vị trí liên tiếp, giữ nguyên phẩm chất & thế hệ).

---

## 3. Hệ Thống Dịch Chuyển Kiểu *Where Winds Meet* + `Dịch Trạm`

- **Loại bỏ Truyền Tống Trận Tu Tiên (`'formation'`):**
  - Hiện `WorldTypes.ts:187` định nghĩa `WorldPortalVisualStyle = 'pathway' | 'formation'` (với 8 vùng cũ đang dùng `'formation'`). Toàn bộ cổng liên kết giữa vùng và cửa Môn Phái mới đều loại bỏ vòng trận pháp Tu Tiên, chỉ giữ `'pathway'` tự nhiên.
- **Dịch Trạm Giang Hồ (`Relay Station`):**
  - Mốc dịch chuyển nhanh trên bản đồ là các **Dịch Trạm** (*Trạm Dịch / Mã Xa / Cột Mốc Sơn Môn*).
  - **Sửa lỗi bulk-unlock trên `master` (`WorldExplorationSystem.ts:680-715::syncProgressionUnlocks` + `WorldMapFastTravelModal.vue:187-194`):**
    - Hiện `syncProgressionUnlocks()` tự động mở khóa hàng loạt vùng Tiên Thiên / Đại Tông Sư chỉ dựa vào cảnh giới / story flag dù người chơi **chưa từng đặt chân tới**, và `WorldMapFastTravelModal.vue` đang đọc `isZoneUnlocked(zoneId)` cho phép bay tự do tới toàn bộ vùng đã mở khóa logic.
    - **Chốt thiết kế v2:** `WorldZoneGraph.ts:352-354` **đã có sẵn tham số `fastTravelUnlockedZoneIds`** (nhưng đang fallback về `unlockedZoneIds` khi bị bỏ trống). Bắt buộc lưu **`unlockedRelayStationIds`** trong Save `v100+`, chỉ mở khóa Fast Travel vào từng Dịch Trạm khi người chơi **tự đi bộ tới và kích hoạt Dịch Trạm đó lần đầu**, rồi truyền đúng tập vùng có Dịch Trạm đã mở qua `fastTravelUnlockedZoneIds` (tách biệt hoàn toàn quyền *được phép đi bộ qua cổng* khỏi quyền *Fast Travel tức thì*).

---

## 4. Luật Tài Nguyên Bản Đồ *(Đồng Bộ Chương #14 & Chương #16)*

1. **Khóa tương tác theo Tâm Pháp Nghề & Không tốn Thể Lực:** Chỉ người chơi đang trang bị **Tâm Pháp Nghề** tương ứng (trong 5 Nghề Ngũ Hành — đã xóa Nghề 8 `linh`) mới có thể tương tác/khai thác điểm tài nguyên của nghề đó trên bản đồ 2.5D; hoạt động nghề **không tiêu tốn Thể Lực**.
2. **100% Tài Nguyên Là `Shared` (Dùng Chung Toàn Shard — VPS Authoritative):**
   - **Tài nguyên thường (`Shared / Unlimited`):** Khu vực chung vô hạn sản lượng nền.
   - **Tài nguyên hiếm (`Shared / Tranh đoạt`):** Điểm tài nguyên hiếm có sản lượng hữu hạn và đồng hồ hồi sinh — **không lưu cục bộ trong save cá nhân như `SharedResourceWorld.ts` hiện tại**, mà chuyển quyền đồng bộ/khóa khai thác lên **VPS Authoritative Server** theo từng Shard (Chương #14 & #16).

---

## 5. Điểm Vênh Tài Liệu Trên `master` Cần Dọn Khi Triển Khai

- `game/docs/systems/world-map.md` và `world-exploration-and-combat.md` ghi nhầm số lượng vùng (`13` hoặc `22` vùng so với `26` vùng thực tế) và nhắc tên file không còn ở `src/` (đã nằm trong `game/legacy-archive/`). Trong code `master`, bản đồ Fast Travel hiện do `WorldMapFastTravelModal.vue` và `WorldZoneMiniatureMap.vue` đảm nhiệm.
