# Chương #4 — Xóa Bỏ Động Phủ Công Trình, Giao Diện PC/PWA & Chiến Lược Trình Diễn / Asset

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21`)
- **Baseline đối chiếu:** `master` commit `08e321d61`
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{buildings,presentation,ui-and-i18n}.md`, `src/data/building/buildings.ts`, `src/core/building/*`, `src/core/game/GameManagerBuildingOps.ts`, `src/components/scenes/dong-fu/*`, `src/components/scenes/world/WorldExplorationSurface.vue`, `src/components/touch/*`, `src/presentation/device/{InputProfile,useInputProfile}.ts` *(tương ứng `src/composables/useInputProfile.ts`)*, `src/composables/world/useWorldInputCommands.ts`, `src/game/scenes/{MainScene,WorldExplorationScene}.ts`, `src/game/presentation/{GamePresentationCoordinator,PhaserSceneAdapter}.ts` *(liên quan)*, `src/presentation/vfx-spatial/engine/SpatialVfxEngine25D.ts`, `src/presentation/background/{DongFuArt,DongFuBuildingArt,DongFuStackLoader}.ts`, `src/data/ui/homeNavigationCatalog.ts`, `src/assets/AssetBundleCatalog.ts`, `game/tests/architecture/singleHomeSurfaceOwner.test.ts`

---

## 1. Xóa Bỏ Hoàn Toàn Động Phủ Công Trình (Chốt Phương Án `1B`)

Thực tế kiểm chứng trên `master` (`08e321d61`): **`WorldExplorationSurface` ĐÃ đang hiển thị toàn màn hình bên trong `DongFuStage.vue:584`**, `MainScene.ts` đang bị tạm dừng ẩn nền (`:264,394`), `DongFuCardGroup.vue:448-543` đã tắt 5/8 thẻ (`DongFuRealmCard`, `DongFuBoard`, `DongFuWorldChatCard`, `DongFuProductionCard`, `DongFuGardenCard` đều `v-if="false"`), `DongFuStackLoader.ts` đã mồ côi, và 3/6 công trình (`teleport_array`, `vendor`, `chi_hien_quan`) đã bị ép `maxLevel: 1`. Đợt tái cấu trúc sẽ **kết thúc sạch sẽ di sản Động Phủ còn sót lại**:

### 1.1. Gỡ bỏ hoàn toàn 6 công trình trong `src/data/building/buildings.ts` & `src/core/building/*`
1. `gathering_outpost` (*Khai Vật Đường*) — không còn tự sinh tài nguyên từ công trình căn cứ.
2. `equipment_hall` (*Khí Đường*) — chuyển sang **Lò Rèn thị trấn** & Nghề Thiết Tượng (Kim).
3. `pill_room` (*Đan Phòng*) — chuyển sang **Y Quán / Dược Phô thị trấn** & Nghề Y Sư (Thủy).
4. `teleport_array` (*Truyền Tống Trận*) — chuyển sang **Dịch Trạm** mở khóa theo bước chân (Chương #2).
5. `vendor` (*Ký Bảo Các*) — chuyển sang **Thương Hội NPC** & **Chợ Ký Gửi** tại thị trấn (Chương #14).
6. `chi_hien_quan` (*Chiêu Hiền Quán*) — xóa hẳn; thay bằng **Tửu Quán / Khách Điếm / NPC Sơn Môn** tương tác trong thế giới (Chương #15 & #17).

### 1.2. Checklist Rủi Ro Kỹ Thuật Khi Gỡ `DongFuStage.vue` & `MainScene.ts` (Bắt Buộc Xử Lý Đồng Bộ)
1. **Bẫy Treo Boot Ở `MainScene.ts:270-274`:** Hiện `MainScene.ts` gọi `sceneAdapter.reportReady(...)` làm nhân chứng sẵn sàng cho route `'home'` của `GamePresentationCoordinator`. **Tuyệt đối không xóa `MainScene.ts` khi chưa chuyển giao `reportReady`** sang `WorldExplorationScene` / `PhaserSceneAdapter` / `PhaserCanvas.vue`, nếu không game sẽ kẹt vĩnh viễn ở lỗi `"Renderer readiness timed out"`.
2. **Vỏ `DongFuStage.vue` & Guard `singleHomeSurfaceOwner.test.ts:33-41`:** `DongFuStage.vue` hiện đang bọc `WorldExplorationSurface`, `SceneDesignCanvas`, L-dock, thanh tài nguyên, hòm thư, `DongFuCardGroup` và giữ `WorldExplorationSurface` sống xuyên `'tribulation'`; đồng thời `singleHomeSurfaceOwner.test.ts` đang kiểm tra trực tiếp cấu trúc này (kể cả nút `'companion'` trong `FunctionOverlayPanel.vue:51`). Phải tái cấu trúc có kiểm soát vỏ trang chủ (tách `DongFuMusicCard` & `DongFuChatbox` ra HUD chung) và cập nhật đồng bộ `singleHomeSurfaceOwner.test.ts`.
3. **Danh Mục Điều Hướng & Preload Bẩn:**
   - `homeNavigationCatalog.ts:318-362` (`HOME_DOCK_ROWS`, `LINH_PHU_FAN_ENTRIES`) vẫn đang lộ **`formation`** và **`companion`** → gỡ bỏ và bổ sung **Môn Phái** / **Ngoại Trang**.
   - `AssetBundleCatalog.ts:25,75` vẫn đang tải trước `DongFuArt` và `DongFuBuildingArt` dù không dùng → gỡ khỏi preload mặc định.
4. **Ràng Buộc Save & SQL (`_check_save_payload`):** `buildings` hiện là mảng bắt buộc ở tầng top-level trong `public._check_save_payload` (`202611100001...:112`), `validateRootGameSaveShape.ts` và `SaveSystem.ts:314` (`reconcileBuildings`) → gỡ bỏ ở migration `v100+` (Chương #1).

---

## 2. Giao Diện PC / Desktop, Nút Thú Cưỡi & Mobile PWA

### 2.1. Desktop (Web & Electron) — Bỏ `DongFuWheel` & Gỡ Thú Cưỡi Phi Kiếm / Liên Đài
- **Loại bỏ hoàn toàn `DongFuWheel.vue`** (bánh xe mở bằng phím `` ` `` trên `master`), duy trì **L-dock thống nhất + phím tắt bàn phím** làm cổng truy cập duy nhất.
- **Gỡ bỏ nút/trạng thái Ngự Kiếm / Liên Đài trên `WorldExplorationSurface.vue` (`08e321d61`):**
  - Scan đĩa xác nhận `game/public/assets/world/mounts/` hiện chỉ có `thanh-van-phi-kiem` và `thanh-lien-phap-dai.png`, đang nối cứng qua `activeMountId`, `PLAYER_MOUNT_SPECS`, `toggleSwordFlightStance` và `cycleActiveMount()` (phím `V`) tại `WorldExplorationSurface.vue:366,971,2006`.
  - **Quyết định v2:** Gỡ bỏ hoàn toàn Phi Kiếm, Liên Đài và phím `V` `cycleActiveMount()`. **Thú Cưỡi** chuyển thành **Ô Trang Bị thứ 7 (`mount`)** cộng `moveSpeed` (Chương #12); phần hình ảnh cưỡi ngựa trên canvas chỉ bật lại khi đội art hoàn thiện bộ sprite 2D cưỡi ngựa Võ Lâm.

### 2.2. Mobile PWA — Ưu Tiên Màn Hình Ngang (`Landscape`), Hoãn Màn Hình Dọc (`Portrait`)
- **Màn hình ngang (`Landscape` — Triển khai trước):** Giữ toàn bộ kiến trúc đa thiết bị và cảm ứng (`InputProfile.ts`, `useInputProfile.ts`, `TouchHudShell.vue`, `TouchJoystick`, `TouchSkillArc`, `useWorldInputCommands.ts`); đổi tên và đồ họa `LinhPhuButton.vue` sang **Chiết Phiến Giang Hồ / Lệnh Bài Giang Hồ**.
- **Màn hình dọc (`Portrait` — `DEFERRED`):** Hoãn thiết kế; giữ `RotateDeviceOverlay.vue` cho đến một đợt thiết kế riêng.

---

## 3. Engine Trình Diễn & Chiến Lược Xử Lý Asset Theo Từng Mảng

- Tiếp tục sử dụng **Phaser 2.5D (`WorldExplorationScene.ts` + `SpatialVfxEngine25D.ts`)** kết hợp **Vue 3** cho Web, PWA và Electron Desktop.

| Mảng Asset | Chiến lược áp dụng | Ghi chú triển khai |
|---|---|---|
| **Giao diện HUD / Chrome (`ui/`, `huyen-kim-chrome.json`, `tokens.ts`)** | **Giữ lại phần lớn** | Tái sử dụng hệ khung Huyền Kim, nút bấm, thanh trạng thái; thay phần mang hình ảnh Động Phủ / Tu Tiên. |
| **Môi trường Thế giới (`world/`, địa hình, công trình, cây đá, Dịch Trạm)** | **Thiết kế & tái tạo lại toàn bộ** | Thay 100% bằng asset từ phiên [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5) qua Map Creation Studio. |
| **Thú cưỡi cũ (`public/assets/world/mounts/thanh-van-phi-kiem*`, `thanh-lien-phap-dai.png`)** | **Xóa hoàn toàn** | Không phù hợp Cao Võ; đợi sprite ngựa Võ Lâm cho Ô trang bị `mount` về sau. |
| **Nền & Lớp Động Phủ (`DongFuArt.ts`, `DongFuBuildingArt.ts`, `DongFuStackLoader.ts`)** | **Gỡ khỏi preload & xóa dần** | Ngừng preload ngay ở `AssetBundleCatalog.ts`. |
| **Nhân vật, Quái vật, VFX chiêu thức, Icon trang bị/nghề, Âm thanh** | **Rà soát riêng từng mảng** | Quyết định cụ thể theo các chương `#8`, `#10`, `#11`, `#12`, `#14`, `#15`, `#17`. |

- **Bất biến & Nợ bundle:** Giữ nguyên `ARCH-006` (không render scene ẩn), `defineAsyncComponent` cho panel nặng, `P16` (`useI18n()` + `i18nKeyParity`), và duy trì ngân sách `< 900KB` đã được `vite.config.ts` `manualChunks` xử lý trên `master`.
