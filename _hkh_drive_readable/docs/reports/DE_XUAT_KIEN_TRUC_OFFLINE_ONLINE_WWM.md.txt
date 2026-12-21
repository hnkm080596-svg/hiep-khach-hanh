# ĐỀ XUẤT KIẾN TRÚC "CHƠI NHƯ GAME OFFLINE + ONLINE KIỂU *WHERE WINDS MEET*" CHO `Hiệp Khách Hành`

> **Mục tiêu tài liệu:** Kiểm tra trực tiếp [README.md](../design/wuxia-reboot/README.md), [01-core-loop-time-save.md](../design/wuxia-reboot/01-core-loop-time-save.md), [14-professions-production-market.md](../design/wuxia-reboot/14-professions-production-market.md), [16-multiplayer-and-map-studio.md](../design/wuxia-reboot/16-multiplayer-and-map-studio.md) cùng mã nguồn thật hiện tại (`MultiplayerShardPort.ts`, `WorldShardAssigner.ts`, `CoopArenaSessionContract.ts`, `ConvoyEscortPvpSystem.ts`, `SharedResourceWorld.ts`, `ConsignmentMarketPort.ts`, `OutfitGachaPort.ts`, `LocalSaveRepository.ts`, `WorldTravelSystem.ts`, `WorldHudHeader.vue`, `202611220001_wuxia_save_v1_consignment_gacha_bounty.sql`) để chỉ rõ: **cần giữ gì, sửa gì và thêm gì** nhằm đưa `Hiệp Khách Hành` về đúng mô hình **Solo-First như game Offline, bật Online tự chọn kiểu *Where Winds Meet* (Yến Vân Thập Lục Thanh)**.

---

## 1. Phân Biệt Sống Còn: "Chơi Như Game Offline" vs "Offline Thật Không Cần Mạng"

Trước khi sửa thiết kế, cần tách bạch rõ 3 mô hình hoàn toàn khác nhau về chi phí server và chống gian lận:

| Mô Hình | Cơ Chế Vận Hành | Trải Nghiệm Người Chơi | Tác Động Tới Chợ / Gacha / PvP | Kết Luận |
|---|---|---|---|---|
| **A. Solo-First + Cloud Save (*Where Winds Meet* / *Genshin* — Khuyên Dùng)** | 90% thời gian chơi trong **Solo World** riêng tư chạy hoàn toàn trên máy người chơi (`0ms` lag, không ai phá). Game vẫn yêu cầu đăng nhập & đồng bộ Save lên Supabase (CAS + WAL). | Cảm giác y hệt game Offline AAA; bấm 1 nút là chuyển sang Thành Trấn Online hoặc mời bạn Co-op/Tỷ Thí. | Bảo vệ được **Chợ Ký Gửi `10%` thuế**, **Outfit Gacha RPC**, **Bảng xếp hạng Boss** và **Truy Nã** vì tiền/đồ được server kiểm tra. | **Tốt nhất** nếu giữ Chợ & Gacha tài khoản. |
| **B. True Offline Local Save + Online Tách Rời (*Diablo II* / *Monster Hunter*)** | Chơi `100%` không cần Internet bằng [LocalSaveRepository.ts](file:///e:/HiepKhachHanh/src/services/save/LocalSaveRepository.ts) (`localStorage`). | Mở game chơi ngay dù mất mạng, không bao giờ phụ thuộc server. | **Không thể cho nhân vật Offline giao dịch vào Chợ Online hay tranh BXH** (vì `localStorage` chỉnh sửa trong 5 giây). Phải bỏ Chợ hoặc tách riêng hẳn 2 loại nhân vật (`Offline` vs `Online`). | Chỉ chọn nếu chấp nhận bỏ/tách Chợ Online. |
| **C. Hybrid Cache + WAL Sync** | Đang mất mạng vẫn chơi tiếp bằng nhật ký WAL (`PendingSaveJournal`), có mạng tự đẩy đồng bộ lên Supabase. | Tạm chịu được rớt mạng chốc lát; nhưng nếu cho offline quá sâu ở trình duyệt web, hacker vẫn có thể sửa snapshot local trước khi đồng bộ. | Hợp làm **bảo hiểm chống mất save khi rớt mạng** cho Mô hình A, không dùng để tin cậy các giao dịch kinh tế phức tạp. | Dùng làm lớp an toàn bổ trợ cho Mô hình A. |

> **Chốt kiến trúc cốt lõi:** Triết lý của *Where Winds Meet* là **Mô hình A**: **1 thế giới cá nhân chạy cục bộ (Solo World) + tách riêng chế độ Xã giao/Co-op tùy chọn + dùng Cloud Save để giữ tính công bằng cho các tính năng Online.**

---

## 2. Những Gì Thiết Kế & Code Hiện Tại ĐÃ Rất Hợp *Where Winds Meet* (Nên Giữ Nguyên)

`Hiệp Khách Hành` thực tế đã sở hữu sẵn bộ khung lý tưởng để chạy Solo-First mà **không cần viết lại lõi gameplay**:

1. **Vòng lặp chiến đấu 60Hz thuần client:** Toàn bộ combat, né đòn `0s` CD, 10 phản ứng Ngũ Hành, combo và AI quái chạy cục bộ trong `src/core/world-combat/**` với `0` độ trễ mạng.
2. **Cơ chế Thể Lực chuẩn WWM (`ClaimResourcePool`):** Như đã chốt ở [README.md:21](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/README.md#L21) và [01-core-loop-time-save.md:43](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/01-core-loop-time-save.md#L43), Thể Lực hồi đầy mỗi `24h`, **Nghề không tốn Thể Lực**, vào Phó bản / thất bại không mất Thể Lực, chỉ trừ khi mở thưởng (`1x..3x`).
3. **Thế giới mở Solo-ready & Dịch Trạm:** `11` zone MCS, `59` NPC, `38` nhiệm vụ, mở khóa Dịch Trạm và fast-travel trong [WorldTravelSystem.ts](file:///e:/HiepKhachHanh/src/core/world/WorldTravelSystem.ts), Đột phá Tâm Ma rút lui `0` phạt chết (`BreakthroughGate.ts`), và Chu Thiên Offline `8h`/`10h`.
4. **Kiến trúc Hexagonal Ports tách sẵn biên giới Online:** Toàn bộ phần mạng hiện đã nằm sau interface chuẩn với sẵn bản local fallback:
   - [MultiplayerShardPort.ts](file:///e:/HiepKhachHanh/src/core/multiplayer/MultiplayerShardPort.ts) (Shard, Peer, Chat, Duel, Co-op, Convoy)
   - [ConsignmentMarketPort.ts](file:///e:/HiepKhachHanh/src/core/market/ConsignmentMarketPort.ts) (Chợ Ký Gửi `10%` thuế)
   - [SharedResourceWorld.ts](file:///e:/HiepKhachHanh/src/core/profession/SharedResourceWorld.ts) (`SharedResourceWorldPort` + `LocalSharedResourceWorld`)
   - [OutfitGachaPort.ts](file:///e:/HiepKhachHanh/src/core/cosmetic/OutfitGachaPort.ts) (Gacha ngoại trang 0 P2W)
   - [LocalSaveRepository.ts:19-22](file:///e:/HiepKhachHanh/src/services/save/LocalSaveRepository.ts#L19-L22) (`SessionSavePort`)

---

## 3. Sáu Điểm Vênh Lớn Trong Thiết Kế Hiện Tại Cần Sửa Để Đúng Chất *Where Winds Meet*

| # | Thiết Kế / Code Hiện Tại Đang Bị Vênh | Vấn Đề Khi Chơi Như Game Offline | Hướng Sửa Chuẩn *Where Winds Meet* |
|---:|---|---|---|
| **1** | **Ép vào Shard MMO + Dedicated VPS ở mọi vùng** ([16-multiplayer:16-33](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/16-multiplayer-and-map-studio.md#L16-L33), [WorldShardAssigner.ts:58-124](file:///e:/HiepKhachHanh/src/core/multiplayer/WorldShardAssigner.ts#L58-L124)) | Tốn chi phí VPS 20Hz-60Hz ngay cả khi người chơi chỉ muốn đi cốt truyện, làm nghề hoặc cày đồ một mình. | Tạo trạng thái **`WorldMode = 'solo' \| 'online_hub' \| 'coop_instance'`** ngay trên [WorldHudHeader.vue](file:///e:/HiepKhachHanh/src/components/world/WorldHudHeader.vue):<br>• `solo` *(mặc định)*: 100% thế giới cá nhân chạy local.<br>• `online_hub`: chỉ bật ở **Thành Trấn & Sơn Môn** (`40-50` người) để giao lưu, tụng kinh, chữa bệnh, tỷ thí.<br>• `coop_instance`: chỉ lập phòng khi chủ động mời 2-3 bạn đi Phó bản hoặc nhận PvP Invasion. |
| **2** | **Khóa chéo 5 Nghề Ngũ Hành bắt buộc mua qua Chợ** ([14-professions:28-62](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/14-professions-production-market.md#L28-L62)) | Nếu không có người bán trên Chợ (hoặc đang chơi một mình kiểu Offline), người chơi bị kẹt cứng đồ Bộ, Đan Luyện Thể và Dược Thiện. | Nguyên tắc Solo-First: **100% nội dung PvE phải tự cung tự cấp được ở `solo`**. Bổ sung **1 trong 2** (hoặc cả 2) van mở:<br>• *(a)* **Thương Hội NPC / Đổi Cống Hiến Môn Phái** bán phôi & nguyên liệu chéo cơ bản/trung cấp với giá cao hơn Chợ `~20-35%` (hoặc giới hạn tuần).<br>• *(b)* Cho **đổi Tâm Pháp Nghề `0` cooldown tuần trong Solo Mode** (chỉ giữ cooldown tuần cho phần thưởng bảng xếp hạng Nghề Online). Chợ lúc này là nơi tối ưu Bạc & kiếm lời nhanh, không phải cổng khóa người chơi đơn. |
| **3** | **Tài nguyên hiếm `contested` khóa toàn Shard trên VPS** ([14-professions:80-87](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/14-professions-production-market.md#L80-L87), [SharedResourceWorld.ts:69-75](file:///e:/HiepKhachHanh/src/core/profession/SharedResourceWorld.ts#L69-L75)) | Buộc phải mở VPS đồng bộ từng bụi cỏ/mỏ quặng; dễ bị farm hết ở shard đông. | Ở `solo`, `LocalSharedResourceWorld` vận hành theo đồng hồ hồi riêng của từng người chơi (bạn bè vào Co-op có thể cùng hái trong thế giới của chủ phòng). Khóa tranh đoạt toàn server chỉ áp dụng cho mỏ sự kiện khi chủ động bật Online. |
| **4** | **PvP Cướp Tiêu & Truy Nã trên Quan Đạo** ([16-multiplayer:37-45](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/16-multiplayer-and-map-studio.md#L37-L45), [ConvoyEscortPvpSystem.ts](file:///e:/HiepKhachHanh/src/core/multiplayer/ConvoyEscortPvpSystem.ts)) | Quan Đạo vốn là tuyến đi bắt buộc nối vùng; người chơi thích Solo dễ bị ức chế nếu bắt buộc gánh PvP. | Tách đôi trong [ConvoyEscortPvpSystem.ts](file:///e:/HiepKhachHanh/src/core/multiplayer/ConvoyEscortPvpSystem.ts):<br>• **Tiêu Thường (Solo):** đi một mình đánh Sơn Tặc AI / Boss phục kích, `0` bị người chơi cướp.<br>• **Opt-in Bounty Invasion (chuẩn WWM):** Chỉ khi người chơi **bật Cờ Giang Hồ** hoặc nhận **Tiêu Hoàng Gia / Bạc Lậu (`+25%` thưởng)** mới cho `1` Hiệp Khách Truy Nã xâm nhập thế giới đánh 1v1 (giữ nguyên Phạt Mức A `300s` Thiên Lao + tịch thu tang vật). |
| **5** | **Phụ thuộc Co-op & Tin Tức Shard (`Cái Bang` / Boss)** ([CoopArenaSessionContract.ts:73](file:///e:/HiepKhachHanh/src/core/multiplayer/CoopArenaSessionContract.ts#L73)) | Thiếu đồng đội thì khó ăn Boss Hoàng Kim; `canAccessShardIntelFeed` mất giá trị khi đi Solo. | • Toàn bộ 7 Phó bản & 5 Boss Hoàng Kim phải cân bằng để **Solo 100% qua được** (có thể thêm **Đệ Tử Môn Phái AI / Smart Assist** đi cùng); Co-op 2-3 người vẫn giữ scale HP `1 + 0.65*(n-1)` + quà Tình Nghĩa.<br>• `canAccessShardIntelFeed` ở `solo` quét kỳ ngộ hiếm/Boss/Thương Nhân Bí Ẩn trên 11 map; lên `online_hub` mới mở thêm feed Shard/Truy Nã. |
| **6** | **Yêu cầu Dedicated VPS từ ngày đầu** ([16-multiplayer:16-22](file:///e:/HiepKhachHanh/docs/design/wuxia-reboot/16-multiplayer-and-map-studio.md#L16-L22)) | Đội chi phí vận hành, phải bảo trì hai backend (`VPS WebSocket` + `Supabase`) ngay trong lúc phần gameplay 3D/AI chưa xong. | **Bỏ yêu cầu VPS Authoritative 20Hz-60Hz ở Giai đoạn 1–2:**<br>• **Solo Mode:** `0$` backend game-loop (client tự chạy combat).<br>• **Supabase thuần:** lo Auth, Cloud Save CAS + WAL, Chợ Ký Gửi SQL, Outfit Gacha RPC, Chat, BXH, Bia Lưu Bút và Realtime Presence cho `online_hub` Thành Trấn.<br>• **Giai đoạn 3 (nếu cần):** mới thêm Room Relay nhẹ cho Co-op 3 người / Tỷ thí 1v1 thời gian thực. |

---

## 4. Bốn Tính Năng Online Bất Đồng Bộ Cực Giàu Chất *Where Winds Meet* Nên Thêm

Các tính năng này **hầu như không tốn server realtime**, tạo cảm giác giang hồ sống động ngay cả khi người chơi đang bật **Solo Mode**:

1. **Bia Lưu Bút / Đèn Trời Giang Hồ (`world_signposts` trên Supabase):** Người chơi đi tới góc khó, chỗ nhảy khinh công hay trước cửa Boss có thể cắm một tấm Bia Ký (lời khuyên, tạo dáng snapshot, gửi kèo tỷ thí). Người chơi Solo đi ngang đọc thấy và có thể nhấn *"Bái Phục"* để tặng danh vọng.
2. **Tỷ Thí Ảnh Thân (Async Ghost Sparring):** Mỗi lần người chơi qua Lôi Đài hoặc tự lưu build, server giữ bản snapshot chỉ số + Tâm Pháp Chiến Đấu. Người khác ở Solo Mode có thể thách đấu **Ảnh Thân** do AI `WorldCombatRuntime` điều khiển mà không cần hai người online cùng lúc.
3. **Mượn Cao Thủ Trợ Chiến (Smart Assist / Ghost Ally):** Khi kẹt Boss Hoàng Kim hay Phó bản ở Solo Mode, cho phép triệu hồi NPC trưởng lão môn phái hoặc ảnh thân bạn bè vào hỗ trợ chiến đấu trong trận.
4. **Sinh Hoạt Cộng Đồng Tại Thành Trấn (`online_hub`):** Chỉ đồng bộ trong Thành Trấn & Sơn Môn — Y Sư chữa debuff Trọng Thương/Thiên Lao cho người khác để lấy Tâm Đắc Nghề, đệ tử Thiếu Lâm tụng kinh tập thể, Trù Sư mở bàn tiệc rượu chia buff `30` phút trước khi đi Phó bản.

---

## 5. Phân Công Điều Chỉnh Theo Đúng Owner (`1 Agent = 1 Mảng Duy Nhất`)

Khi bạn chốt hướng triển khai, toàn bộ chỉnh sửa sẽ giao thẳng về đúng Owner chuyên trách trong [HO_SO_20_OWNER_AGENTS.md](file:///e:/HiepKhachHanh/docs/reports/HO_SO_20_OWNER_AGENTS.md):

| Owner Phụ Trách | Việc Điều Chỉnh Kiến Trúc *Where Winds Meet* | File Trọng Tâm |
|---|---|---|
| **[Owner 16](conversation://4f53e4f4-e999-4a96-b1c6-7a21161dd895)** *(Multiplayer)* | Thêm `worldMode: 'solo' \| 'online_hub' \| 'coop_instance'`; tách Tiêu Thường Solo vs Opt-in Bounty Invasion; bổ sung Snapshot Ảnh Thân & Bia Lưu Bút (`Signpost`). | `MultiplayerShardPort.ts`, `WorldShardAssigner.ts`, `ConvoyEscortPvpSystem.ts`, `WorldMultiplayerClientService.ts` |
| **[Owner 17](conversation://3cac3c88-9371-47de-91ff-0331c394949d)** *(Save & Supabase)* | Xây Supabase Auth + CAS Cloud Save + `PendingSaveJournal` (WAL); bỏ ràng buộc phải mở VPS ở Phase 1–2; viết migration `world_signposts`, `ghost_snapshots`, `character_saves` RPC-only. | `SessionCoordinator.ts`, `services/save/`, `supabase/migrations/` |
| **[Owner 12](conversation://22af7903-495b-490b-9dc0-d566bc959ee4)** & **[Owner 10](conversation://a4bd700b-3a3e-48e2-aded-b16c402392a8)** | Bảo đảm `100%` self-sufficient ở Solo Mode (nguồn nguyên liệu chéo qua Thương Hội NPC / Cống Hiến hoặc nới cooldown đổi nghề Solo). | `WuXingProfessionSystem.ts`, `SharedResourceWorld.ts`, `starterMerchantCatalog.ts` |
| **[Owner 13](conversation://a4cc6717-8807-4e45-bedc-2f2bfac9609d)** *(Chợ & Bạc)* | Vá lỗi mất đồ túi đầy, thêm FIFO Escrow và đấu nối `SupabaseConsignmentMarket` qua `ConsignmentMarketPort`. | `LocalConsignmentMarket.ts`, `SilverLedger.ts`, `ConsignmentMarketPort.ts` |
| **[Owner 15](conversation://ee976a31-326f-4a0f-aa82-eed1de1d837a)** *(Phó bản & Boss)* | Bảo đảm `7` Phó bản & `5` Boss Hoàng Kim đánh qua được ở Solo Mode (thêm Smart Assist đồng hành) nhưng vẫn thưởng thêm khi đi Co-op. | `DungeonSystem.ts`, `ClaimResourcePool.ts`, `CoopArenaSessionContract.ts` |
| **[Owner 07](conversation://8afcd37a-101c-42a0-81f5-a70ed522c11d)** *(Cái Bang/Đào Hoa/Ngũ Độc)* | Mở rộng `canAccessShardIntelFeed` hoạt động hữu ích ở cả Solo (báo Boss/Kỳ ngộ/Thương nhân bí ẩn) lẫn `online_hub` (tin Truy Nã/Chợ). | `caiBangModule.ts`, `NpcInteractionAuthority.ts` |
| **[Owner 19](conversation://c43e51a2-09ca-41bb-8433-81caa68c6ff5)** & **[Owner 18](conversation://8bdbf89b-1093-452c-aa14-13186f124343)** | Thêm nút chuyển `Solo / Giang Hồ (Online Hub)` trên [WorldHudHeader.vue](file:///e:/HiepKhachHanh/src/components/world/WorldHudHeader.vue); render Ảnh Thân / Bia Lưu Bút / Peer Thành Trấn trong `ws3d`. | `WorldHudHeader.vue`, `WorldViewport.vue`, `src/game/ws3d/` |

---

## 6. Ba Quyết Định Cần Bạn Chốt Trước Khi Sửa Design Bible & Giao Việc

1. **Chế độ Save & Chống Gian Lận:** Chọn **Mô hình A** *(chuẩn Where Winds Meet thật: chơi Solo mượt như Offline nhưng đăng nhập & lưu Save lên Supabase để dùng chung Chợ Ký Gửi/Gacha/BXH)* hay **Mô hình B** *(Offline không cần Internet `localStorage`, tách hẳn nhân vật Offline với Online hoặc bỏ Chợ liên server)*?
2. **Mở Khóa Solo cho 5 Nghề Ngũ Hành:** Để người chơi một mình không bị kẹt đồ Bộ / Đan / Dược Thiện, bạn chọn **(2a)** cho Thương Hội NPC bán nguyên liệu chéo đắt hơn Chợ ~25% (có giới hạn tuần), hay **(2b)** bỏ cooldown 1 tuần đổi Tâm Pháp Nghề khi đang ở Solo Mode, hay **kết hợp cả hai**?
3. **Quy Tắc PvP Cướp Tiêu / Truy Nã:** Đồng ý chuyển Quan Đạo sang **Tiêu Thường Solo (Sơn Tặc AI, `0` bị cướp)** + **Opt-in Bounty Invasion / Tiêu Hoàng Gia (`+25%` Bạc, bật cờ cho Truy Nã xâm nhập 1v1)** đúng tinh thần *Where Winds Meet* không?
