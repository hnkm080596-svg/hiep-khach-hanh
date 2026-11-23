# Bộ Thiết Kế Tái Cấu Trúc Cao Võ Kiếm Hiệp (`Wuxia Reboot Design Bible`)

- **Phiên bản tài liệu:** **`v2.2 — Code-Aligned (Zero-TBD Design Complete)`** *(Đã đối chiếu 100% với code thật trên nhánh `master`, hoàn tất Bách Khoa Toàn Thư 15 Bộ Kim Dung tại Phụ lục 17A, và **khóa xong 100% các hạng mục TBD thiết kế** — chỉ giữ lại phần sản xuất art về sau và lộ trình làm từng Môn Phái Kim Dung một)*
- **Ngày cập nhật:** `2026-11-21`
- **Baseline đối chiếu code thật:** nhánh `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99`, migration `202611200001_open_save_v99_formation_and_alchemy.sql` → mục tiêu Wuxia Reboot **`v100+`**)
- **Mục đích:** Làm kim chỉ nam kỹ thuật & thiết kế đồng bộ cho **18 mục (`17` Chương + Phụ lục Thế Giới, Quái/Boss, Nhiệm Vụ, Môn Phái, Ma Trận Sản Xuất Asset & Art Bible `18A` — `29` tài liệu)** trước khi mở worktree triển khai code.

---

## 1. Hiến Pháp Thiết Kế (`v2.2 — Code-Aligned`)

### 1.1. Định vị Chủ đề: Cao Võ Kiếm Hiệp & Môn Phái Kim Dung
- Lấy cảm hứng **Kim Dung đỉnh cao / Phong Vân / *Where Winds Meet***: **Môn Phái Võ Lâm (làm từng phái một từ kho Phụ lục `17A`, mỗi phái một hệ thống đặc trưng — là cái gốc và cái hay nhất của game)**, võ học nội gia, Kỳ Kinh Bát Mạch, Thần Binh, 5 Nghề Ngũ Hành và PvP Cướp Tiêu trên Giang Hồ.
- Tận dụng nền tảng thực chiến 60Hz `WorldCombatRuntime` & `SpatialVfxEngine25D`; dọn sạch hoàn toàn tàn dư Turn Battle / `CombatScene.ts` (`194` file), Động Phủ 6 nhà, Vẫn Đạo tử vong / Trọng Tu (`VanDaoEngine`, `LifeCycleManager`), Hành Đạo, Phù/Trận (`97` file), **`GemCombatRuntime` (`10` Ngọc Ấn)**, Đồng Hành (`59` file), Nghề #8 `linh` (`1.616` dòng), và Thú cưỡi Phi Kiếm / Liên Đài.
- **Tái tạo thế giới & công cụ nội bộ:** Toàn bộ bản đồ 2.5D dựng lại bằng kho asset ở phiên [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5) (`art-output/asset-vault-pilot-20261118/`) thông qua **Map Creation Studio** (`game/tools/map-creation-studio/`, bản R1 đã có sẵn trên `master` `08e321d61`, mở rộng lên R2/R3).

### 1.2. Ranh giới Online vs Offline & Hạ tầng Backend 2 Tầng (`VPS + Supabase`)
- **Online (Chủ động):**
  - Thực chiến 2.5D thời gian thực 100% (giữ `WorldAutoFarmController` / `SmartAutoPatrolFSM` như công cụ trợ lực MMO ngắn hạn).
  - Làm nghề trực tiếp (`0 Thể Lực`), đi Bí Cảnh/hoạt động, tương tác cốt truyện/Môn Phái và giao thương **Chợ Ký Gửi (thuế 10%, `10–15` ô, `48h`, cọc `2%`)**.
  - **Thể Lực (`ClaimResourcePool.ts`, hồi đầy `24h`):** Phong cách *Where Winds Meet* — **chỉ trừ khi trả về tài nguyên/phần thưởng** (thắng Minigame Ngũ Căn, mở thưởng Bí Cảnh / Tinh Anh / Boss Vùng `1×..3×`; **nghề nghiệp KHÔNG tốn Thể Lực**).
- **Offline (Tích lũy có trần `8 giờ = 28,800 giây`):**
  - **Tu Luyện Cảm Ngộ:** Tắt game = mặc định vận công tu luyện theo **giây** (trần `8h = 1 Hoàn Mỹ Chu Thiên`); xóa bỏ ngồi thiền tăng theo giây online và kết toán thống nhất SAU khi restore xong toàn bộ manager.
  - **Chờ mẻ nghề:** Đồng hồ chín chạy theo giờ thực, chín xong **dừng chờ thu hoạch** (xóa hết vòng auto lặp vô hạn và `GameManagerAutoFarmOps`).
- **Hạ tầng Online 2 tầng (`Quyết định B`):**
  - **Dedicated VPS (Authoritative WebSocket Server, nâng cấp `AuthoritativeGameServer.ts`):** Shard 2.5D (`15–20` dã ngoại / `40–50` thành trấn), Co-op 3p, Tỷ Thí 1v1, khóa **Tài nguyên hiếm `Shared`**, và **PvP Cướp Tiêu + Truy Nã Phạt Mức A**.
  - **Supabase (Postgres + Auth + RPC):** Đăng nhập, Cloud Save CAS `v100+` (`public._check_save_payload`), World Chat, **Chợ Ký Gửi nguyên tử (`10%` thuế)**, **Server-Authoritative Outfit Gacha RPC (Full Model Swap)**.

### 1.3. Luật Cốt Lõi Khóa Chặt (`2026-11-21` — `Zero-TBD`)
- **Không có Vẫn Đạo tử vong / Trọng Tu (Ch. #7):** Đã bỏ hoàn toàn cơ chế chết mất nhân vật và Phế Công Trọng Tu; thua Lôi Đài Phá Cảnh chỉ lui về rèn lại và thử lại miễn phí `0` Thể Lực (vẫn giữ **Phẩm chất Phá Cảnh** & thử thách **Vô Trang Bị**).
- **Trang Bị Tuyệt Đối & Tách Bộ × Bậc (Ch. #10, #11, #12):**
  - *"Trang bị chỉ có thể được mua hoặc tạo ra."* Gỡ bỏ `equipmentRolls` khỏi toàn bộ Boss & Phó Bản Tuần.
  - **Ngũ Căn `10..10,000`:** Tách đôi **Phẳng `×10`** + **Rating Giảm Dần theo $K_{\text{zone}}$ hàm mũ `×10`** (triệt tiêu nổ `O(n²)` ở `StatCalculator.ts`).
  - **12 Bộ Trang Bị tách độc lập Bậc (`Cross-Tier Set Counting`):** Bất kỳ Bộ nào cũng rèn được ở mọi Bậc và cộng hưởng xuyên Bậc; `36` hiệu ứng `[2/4/6]` chạy thực trong `WorldCombatRuntime.ts` theo giây.
  - **Bảo Thạch tinh gọn:** Bỏ hoàn toàn `GemCombatRuntime` (`10` Ngọc Ấn); giữ đúng **Trợ Rèn** (`ArtisanSystem`) + **Khảm 6 ô lấy Chỉ Số Bản Năng**.
  - **Thú Cưỡi (`mount`):** Là **Ô Trang Bị thứ 7**, hoạt động thuần túy cộng chỉ số/`moveSpeed` (đã chốt nhân vật chạy bộ, bỏ anim cưỡi ngựa — xem [Mục #18](./18-asset-production-matrix.md)).
- **Pool `34+1` Thiên Phú Đồng Trọng Số (`weight = 1`) (Ch. #9):** Bỏ phân bậc đẳng cấp; gồm `6` Công Kích + `6` Phòng Thủ + `6` Tu Luyện + `6` Giang Hồ + `10` cho 5 Nghề (`2` cái/nghề) + `1` Easter Egg **`Tư Chất Bình Phàm → Đại Trí Nhược Ngu`**.
- **Gacha Ngoại Trang, UI 3 Tâm Pháp, Audio & Truy Nã (Ch. #5, #15, #16):** Gacha Ngoại Trang = **Full Model Swap 8 hướng** (Supabase RPC, `70/20/7.5/2.2/0.3%`, Pity `30/90/180`, Tơ Gấm, Lệnh Bài Ngoại Trang, `0` P2W); Khung **UI 3 Ô Tâm Pháp** thống nhất; Kiểm kê **`20` file Audio** (`12` ambient + `8` footstep) từ kho `6b238796`; Truy Nã Cướp Tiêu áp **Phạt Mức A**.

### 1.4. Bảng Chuẩn Hóa Thuật Ngữ Lõi

| Khái niệm cũ (`master`) | Tên mới (`Cao Võ Kiếm Hiệp`) | Bản chất & Luật vận hành |
|---|---|---|
| `CombatEntity.currentMp` *(hiển thị `qi`)* | **Nội Lực** *(thanh mana)* | Năng lượng tiêu hao khi tung chiêu thực chiến 2.5D, tự hồi nhanh trong trận. |
| `cultivation` | **Cảm Ngộ khả dụng** *(`insightCurrent`)* | **Tiền tệ** nhận từ Tâm Pháp Tu Luyện lúc Offline & thiên tài địa bảo, tiêu mở nút **Tâm Pháp Chiến Đấu & Nghề**. |
| `totalCultivationGained` | **Tổng Cảm Ngộ** *(`totalInsightGained`)* | **Chỉ tăng không giảm** để xác nhận mốc **Cảnh Giới** (tiêu Cảm Ngộ khả dụng không làm tụt cảnh giới). |
| `ClaimResourcePool` *(hiện đang `8h`)* | **Thể Lực** *(sửa lên `24h`, WWM)* | Giới hạn nhịp nhận thưởng Online (Minigame Ngũ Căn, Bí Cảnh, Tinh Anh/Boss Vùng — **Nghề KHÔNG tốn**); chỉ trừ khi trả thưởng. |
| *(Chưa tách biệt)* | **Kinh Nghiệm Võ Học** *(`combatExp`)* | Nhận từ thực chiến Online, nâng cấp Level **Tâm Pháp Chiến Đấu** & Đúc Thần Binh. |
| *(Đa nghề cũ)* | **Kinh Nghiệm Nghề** *(`professionExp`)* | Nhận từ 5 Nghề Ngũ Hành Online, nâng bảng **Tâm Pháp Nghề**. |
| *Chu Thiên cũ* | **Chu Thiên số nguyên** *(`8h/ngày`)* | **`60 giây = 1 Tiểu`**, **`60 Tiểu = 1 Đại` (`1h`)**, **`8 Đại = 1 Hoàn Mỹ Chu Thiên` (`8h`)**; không phạt đứt chuỗi. |
| `WorldSectCatalog` (3 Tiên Tông) | **Môn Phái Võ Lâm (Kim Dung)** | Cái gốc của game: xuất phát **Vô Môn Vô Phái**, vào **1** phái (chỉ đổi qua **Phản Phái**), làm từng phái một với cơ chế riêng. |

---

## 2. Mục Lục `18` Mục (`17` Chương + Phụ Lục `02A`, `11A`, `15A`, `17A–17F` & Ma Trận Asset `18`) (`v2.2 — Code-Aligned`)

| # | Cụm chức năng | Trạng thái | Tài liệu |
|---|---|---|---|
| 1 | Kiến trúc lõi, Vòng đời Online/Offline, Thời gian & Save `v100+` | ✅ Đã chốt (`v2.1`) | [01-core-loop-time-save.md](./01-core-loop-time-save.md) |
| 2 | Đại Thế Giới 2.5D, Cổng `pathway`, Dịch Trạm WWM & Sinh Thái Tài Nguyên | ✅ Đã chốt (`v2.2`) | [02-world-portals-resources-map.md](./02-world-portals-resources-map.md) |
| 02A | **Phụ Lục: Quy Hoạch Đại Thế Giới (`5` Thành Trấn · `10` Dã Ngoại · `4` Quan Đạo)** | ✅ Đã chốt (`v2.2`) | [02a-world-towns-routes-topology.md](./02a-world-towns-routes-topology.md) |
| 3 | Trải Nghiệm Người Chơi, Dẫn Lộ Phong Ảnh, Tuần Tra & Chiến Báo | ✅ Đã chốt (`v2.1`) | [03-ux-navigation-patrol-telemetry.md](./03-ux-navigation-patrol-telemetry.md) |
| 4 | Xóa Động Phủ, Cổng Boot `MainScene`, Giao Diện PC/PWA & Asset | ✅ Đã chốt (`v2.1`) | [04-dong-fu-ui-pwa-presentation.md](./04-dong-fu-ui-pwa-presentation.md) |
| 5 | Tu Luyện Cảm Ngộ, Cảnh Giới Võ Lâm, 3 Tâm Pháp & Khung UI 3 Ô | ✅ Đã chốt (`v2.2`) | [05-cultivation-realms-heart-methods.md](./05-cultivation-realms-heart-methods.md) |
| 6 | Luyện Thể 4 Chương, Kỳ Kinh Bát Mạch, `Quán Thể` Chủ Động & Ngũ Căn `×10` | ✅ Đã chốt (`v2.1`) | [06-body-meridians-ngucan.md](./06-body-meridians-ngucan.md) |
| 7 | Lôi Đài Phá Cảnh 2.5D, Phẩm Chất Phá Cảnh & Gỡ Bỏ Vẫn Đạo / Trọng Tu | ✅ Đã chốt (`v2.1`) | [07-vandao-tribulation-breakthrough.md](./07-vandao-tribulation-breakthrough.md) |
| 8 | 4 Hệ Võ Công, Hộp Tâm Pháp Chiến Đấu & Tiến Hóa Luật A13 | ✅ Đã chốt (`v2.1`) | [08-martial-arts-combat-heart-methods.md](./08-martial-arts-combat-heart-methods.md) |
| 9 | Cây Nút Tâm Pháp, Bể Bị Động, Xóa Hành Đạo & `34+1` Thiên Phú `weight=1` | ✅ Đã chốt (`v2.2`) | [09-node-tree-hanhdao-talents.md](./09-node-tree-hanhdao-talents.md) |
| 10 | Pipeline 2.5D, Chỉ Số `×10` & Rating $K_{\text{zone}}$ Hàm Mũ, 10 Phản Ứng | ✅ Đã chốt (`v2.2`) | [10-combat-pipeline-stats-elements.md](./10-combat-pipeline-stats-elements.md) |
| 11 | Quái Vật, Bí Cảnh 2.5D, Gỡ `equipmentRolls` & Thể Lực `24h` | ✅ Đã chốt (`v2.2`) | [11-enemies-dungeons-drops-stamina.md](./11-enemies-dungeons-drops-stamina.md) |
| 11A | **Phụ Lục: Hệ Quái Dã Ngoại, Quái Xanh/Vàng, Boss Sát Thủ & Đại Boss Hoàng Kim (JX1)** | ✅ Đã chốt (`v2.2`) | [11a-bestiary-mobs-bosses-jx1.md](./11a-bestiary-mobs-bosses-jx1.md) |
| 12 | Trang Bị 7 Ô (+ Thú Cưỡi), 12 Bộ Tách Bậc & Bảo Thạch Tinh Gọn | ✅ Đã chốt (`v2.2`) | [12-equipment-sets-gems-bag.md](./12-equipment-sets-gems-bag.md) |
| 13 | Đúc Thần Binh 4 Giai Đoạn × Minh Ký & Sửa Telemetry 2.5D | ✅ Đã chốt (`v2.2`) | [13-natal-weapon-mingji.md](./13-natal-weapon-mingji.md) |
| 14 | 5 Nghề Ngũ Hành (Xóa `linh`), Tài Nguyên `Shared` & Chợ Ký Gửi (`10%`) | ✅ Đã chốt (`v2.2`) | [14-professions-production-market.md](./14-professions-production-market.md) |
| 15 | Nhiệm Vụ Võ Lâm, Gacha Full Model (RPC), Thành Tựu, Danh Hiệu & 20 Audio | ✅ Đã chốt (`v2.3`) | [15-quests-gacha-achievements-audio.md](./15-quests-gacha-achievements-audio.md) |
| 15A | **Phụ Lục: Hệ Thống `5` Tầng Nhiệm Vụ (`WQ` Chính Tuyến · `UQ` Phụ Duy Nhất · `RQ` Kỳ Ngộ Ngẫu Nhiên)** | ✅ Đã chốt (`v2.2`) | [15a-wuxia-quest-lines.md](./15a-wuxia-quest-lines.md) |
| 16 | Hạ Tầng `VPS + Supabase`, Shard/Chợ, PvP Cướp Tiêu (Mức A) & Map Studio | ✅ Đã chốt (`v2.1`) | [16-multiplayer-and-map-studio.md](./16-multiplayer-and-map-studio.md) |
| 17 | **Hệ Thống Môn Phái Võ Lâm (Kim Dung) — Trụ Cột Gốc Làm Từng Phái Một** | ✅ Đã chốt (`v2.6`) | [17-martial-sects-kim-dung.md](./17-martial-sects-kim-dung.md) |
| 17A | **Phụ Lục: Bách Khoa Toàn Thư Toàn Bộ Môn Phái & Thế Lực Kim Dung (15 Bộ)** | ✅ Hoàn tất (`v2.1`) | [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md) |
| 17B | **Phụ Lục: Đặc Tả Môn Phái #1 — Thiếu Lâm Tự (`Hành Kim · Chính Đạo` · `Vertical Slice Mẫu`)** | ✅ Đã chốt (`v2.2`) | [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md) |
| 17C | **Phụ Lục: Đặc Tả Môn Phái #2 — Võ Đang Phái (`Hành Thổ · Chính Đạo`)** | ✅ Đã chốt (`v2.2`) | [17c-sect-02-vo-dang.md](./17c-sect-02-vo-dang.md) |
| 17D | **Phụ Lục: Đặc Tả Môn Phái #3 — Ngũ Độc Giáo (`Hành Mộc · Tà Phái`)** | ✅ Đã chốt (`v2.2`) | [17d-sect-03-ngu-doc.md](./17d-sect-03-ngu-doc.md) |
| 17E | **Phụ Lục: Đặc Tả Môn Phái #4 — Đào Hoa Đảo (`Hành Thủy · Trung Lập`)** | ✅ Đã chốt (`v2.2`) | [17e-sect-04-dao-hoa-dao.md](./17e-sect-04-dao-hoa-dao.md) |
| 17F | **Phụ Lục: Đặc Tả Môn Phái #5 — Cái Bang (`Hành Hỏa · Chính / Giang Hồ`)** | ✅ Đã chốt (`v2.2`) | [17f-sect-05-cai-bang.md](./17f-sect-05-cai-bang.md) |
| 18 | **Ma Trận Khớp & Sản Xuất Asset 2.5D (`5` Phái · Quái/Boss JX1 · Thế Giới · Tiêu Xa · Audio · VFX)** | ✅ Đã chốt (`v1.0`) | [18-asset-production-matrix.md](./18-asset-production-matrix.md) |
| 18A | **Phụ Lục: Art Bible Chính Thức — Unified Wuxia 2.5D Cel Anime (`Panel C + Mẫu 3B`)** | ✅ Đã chốt (`v1.0`) | [18a-art-bible-anime-cel.md](./18a-art-bible-anime-cel.md) |

---

## 3. Tổng Kết Hoàn Tất 100% Thiết Kế Lõi (`Zero-TBD`) & Hạng Mục Hậu Kỳ / Art

Toàn bộ các hạng mục thiết kế hệ thống của **17 Chương + Phụ lục `02A · 11A · 15A · 17A` & Trọn Bộ `5/5` Phái Ngũ Hành (`17B–17F`)** đều đã chốt xong **100% — Sẵn sàng triển khai Đợt 1**:
- ✅ **Trọng Tu / Vẫn Đạo (Ch. #7):** Bỏ hoàn toàn.
- ✅ **Khung UI 3 Ô Tâm Pháp (Ch. #5):** Đã khóa bố cục.
- ✅ **Thiên Phú (Ch. #9):** Đã khóa `34+1` Thiên Phú đồng trọng số `weight = 1`, bỏ phân bậc, kèm `Tư Chất Bình Phàm → Đại Trí Nhược Ngu`.
- ✅ **Bảo Thạch & 12 Bộ Trang Bị (Ch. #12):** Bỏ `GemCombatRuntime` (10 Ngọc Ấn), giữ 2 tác dụng sạch (Trợ Rèn + Khảm 6 ô); khóa **12 Bộ tách Bậc** (`Cross-Tier Set Counting`) + `36` hiệu ứng 2.5D Realtime.
- ✅ **Gacha Ngoại Trang & Audio (Ch. #15):** Khóa **Full Model Swap 8 hướng** (RPC `70/20/7.5/2.2/0.3%`, Pity `30/90/180`, Tơ Gấm) + kiểm kê `20` file Audio `6b238796`.
- ✅ **Chợ, Shard & PvP (Ch. #16):** Khóa Chợ `10–15` ô / `48h` / cọc `2%`, Shard `15–20` & `40–50`, PvP Truy Nã **Phạt Mức A**.

Các hạng mục duy nhất còn lại thuộc nhóm **chủ động hoãn / sản xuất art / mở rộng dần theo bản cập nhật**:

| Nguồn | Hạng mục Hậu Kỳ / Sản Xuất (`Deferred / Incremental`) | Ghi chú |
|---|---|---|
| Chương #4 | Giao diện **Mobile PWA Màn Hình Dọc (`Portrait`)** | `DEFERRED` — hoãn tới khi có thiết kế thao tác thuận tay riêng. |
| Chương #12 | **Anim Cưỡi Ngựa cho Ô Trang Bị #7 (`mount`)** | **Đã chốt BỎ sản xuất anim cưỡi ngựa** ([Mục #18](./18-asset-production-matrix.md)): nhân vật chạy bộ trên bản đồ; Ô `mount` giữ làm trang bị cộng chỉ số / `moveSpeed` để không nhân đôi chi phí render cho toàn bộ ngoại trang Gacha. |
| Chương #15 | Tuyển chọn & xuất gói **BGM Võ Lâm & SFX chiêu thức 2.5D** | Ngoài `20` file Ambient/Footstep đã trích ở VSK, `AssetBundles/audio` đã có sẵn **`903` file** (`40` BGM, `325` `skillsound`, `102` UI SFX, `110` footsteps…) — chỉ cần lọc xuất theo [Mục #18](./18-asset-production-matrix.md) khi vào Đợt 5. |
| Chương #17, #17A–#17F | **Mở rộng thêm Phái #6 → N sau khi ra mắt Bộ `5/5` Ngũ Hành** | Đã chốt xong **100% `5/5` Phái Ngũ Hành Mở Màn**: **Thiếu Lâm (`17B` Kim) · Ngũ Độc (`17D` Mộc) · Đào Hoa Đảo (`17E` Thủy) · Cái Bang (`17F` Hỏa) · Võ Đang (`17C` Thổ)**; mở rộng thêm #6..N từ kho [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md) theo các bản cập nhật sau. |

---

## 4. Lộ Trình Triển Khai Kỹ Thuật Đề Xuất (5 Đợt Theo Thứ Tự Phụ Thuộc)

1. **Đợt 1 — Nền Lõi, Save `v100+` & Dọn Di Sản Tu Tiên:**
   - Tách bạch Online/Offline (`OfflineProgressSystem` chạy **sau** manager restore, tách background-tab clamp khỏi `DEFAULT_MAX_OFFLINE_SECONDS = 8h`), `ClaimResourcePool = 24h`, Ngũ Căn `×10`/thập phân (`stores/player.ts:577`), `Quán Thể` chủ động, dọn `CultivationSystem` không reset về `0`.
   - Rút bỏ Động Phủ (`re-wire sceneAdapter.reportReady` khỏi `MainScene.ts`), **xóa `VanDaoEngine` / `FateRiskCalculator` / `LifeCycleManager`**, trích xuất foundation types trước khi xóa `194` file Turn Battle/`CombatScene`, xóa `GemCombatRuntime.ts` & `GemCombatTypes.ts`, xóa `97` file Phù/Trận, `59` file Đồng Hành, `HanhDaoSystem`, `StageSystem`, Nghề #8 `linh` (`1.616` dòng), Phi Kiếm/Liên Đài; cập nhật SQL `public._check_save_payload` lên `v100+` (duy trì kiểm định `< 900KB` đã chia chunk ở `vite.config.ts`).
2. **Đợt 2 — Hệ Thống Chiến Đấu 2.5D, Stat `×10` & Lôi Đài Phá Cảnh:**
   - Triển khai **Flat `×10` + Hyperbolic Rating theo $K_{\text{zone}}$ hàm mũ `×10`** (`StatCalculator.ts` + `Armor.ts`); cài đặt **Pool `34+1` Thiên Phú đồng trọng số (`weight=1`, `TalentPassives` theo giây) + 12 Bộ tách Bậc (`36` `activeBonuses`)** cho `WorldCombatRuntime.ts` + gỡ `formationRole` khỏi `GemRegistry.ts`.
   - Tháo khóa Rule A13 cũ (`cultivationPathIsolation.test.ts` + `Object.defineProperty pathwayId` + mở khóa 10 Phản Ứng); nối `NodeSystem` vào 4 Executor & UI 3 Ô Tâm Pháp; nối `TribulationPlayerSkillPort` + `savedOverworldAnchor` cho Lôi Đài Phá Cảnh; sửa `StatCap.ts` bỏ `shatteredThroughTurn`; gỡ `equipmentRolls` khỏi toàn bộ Boss/Phó Bản Tuần & nối `ClaimResourcePool` vào `DungeonSystem`.
3. **Đợt 3 — Trang Bị 7 Ô, Đúc Thần Binh & Môn Phái Giai Đoạn 0:**
   - Hoàn thiện 7 ô trang bị (thêm `mount`) & 12 Bộ tách Bậc (`Cross-Tier Set Counting`); sửa `getArtifactExperienceReward` / `normalizeArtifactProgress` cho Đúc Thần Binh 4 Giai Đoạn (5 phẩm) + khôi phục telemetry 2.5D cho 13 chữ Mệnh Văn (`WorldCombatSettlement.ts`).
   - Dựng nền **`MartialSectSystem` / `MartialSectRegistry`** + trạng thái **Vô Môn Vô Phái** + khung **Phản Phái** (xóa `ngu_uan`, `kiem_tong`, `tran_nhac`), sẵn sàng triển khai từng Môn Phái Kim Dung một từ Phụ lục `17A`.
4. **Đợt 4 — Kinh Tế 5 Nghề Ngũ Hành & Hạ Tầng Online `VPS + Supabase`:**
   - Hợp nhất `WuXingProfessionSystem` cho 5 Nghề (*Thiết Tượng – Lâm Nông – Y Sư – Trù Sư – Tiêu Sư*; bổ sung timed mining/forge & minigame búa ở `ArtisanSystem.ts`); sửa `SpiritStoneLedger.ts` (gỡ cap ngày `market_sale`, thống nhất `UTC+0`).
   - Triển khai **Dedicated VPS WebSocket Server (`AuthoritativeGameServer`)** cho Shards (`15–20` / `40–50`), Co-op (dùng Thể Lực `ClaimResourcePool`), 1v1 Duel, khóa Tài nguyên hiếm `Shared` và **PvP Cướp Tiêu + Truy Nã Phạt Mức A**; triển khai **Supabase RPC** cho Chợ Ký Gửi (thuế `10%`, `10–15` ô, `48h`, cọc `2%`) & Outfit Gacha (`Full Model Swap`).
5. **Đợt 5 — Thế Giới Mới, Môn Phái Kim Dung #1..N, Nội Dung & Ngoại Trang:**
   - Mở rộng **Map Creation Studio R2/R3** dựng lại bản đồ 2.5D theo [02a-world-towns-routes-topology.md](./02a-world-towns-routes-topology.md) (`5` Thành Trấn · `10` Dã Ngoại · `4` Quan Đạo) & phân bố quái/Boss JX1 ([11a-bestiary-mobs-bosses-jx1.md](./11a-bestiary-mobs-bosses-jx1.md)) từ kho [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5) + Dịch Trạm WWM + `Guiding Wind`; kích hoạt `AchievementSystem`, giữ `Danh Hiệu`, làm mới Nhiệm vụ `5` tầng ([15a-wuxia-quest-lines.md](./15a-wuxia-quest-lines.md)) + Âm thanh (`audio-combat` 2.5D + `20` file Audio `6b238796`), và triển khai trọn bộ **5 Môn Phái Ngũ Hành Mở Màn** (**Thiếu Lâm [Kim, `17B`]** · **Ngũ Độc [Mộc, `17D`]** · **Đào Hoa Đảo [Thủy, `17E`]** · **Cái Bang [Hỏa, `17F`]** · **Võ Đang [Thổ, `17C`]**) trước khi mở thêm #6..N qua các bản cập nhật sau!
