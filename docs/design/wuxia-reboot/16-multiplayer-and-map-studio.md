# Chương #16 — Kiến Trúc Online `VPS + Supabase`, PvP Cướp Tiêu & Map Studio R2/R3

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21` — chốt Hybrid `VPS + Supabase`, Sức chứa Shard `15–20` / `40–50`, Chợ `10–15` ô / `48h` / cọc `2%`, PvP Truy Nã Phạt Mức A)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`; `feat(mcs): consolidate Map Creation Studio R1 cleanly on master`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/multiplayer/{WorldShardTypes,WorldShardAssigner,ShardCombatAuthority,CoopArenaSessionContract,DuelSessionStateMachine,MultiplayerWireProtocol}.ts`, `src/services/multiplayer/{WorldMultiplayerClientService,MultiplayerTransport,InMemoryMultiplayerTransport}.ts`, `src/server/AuthoritativeGameServer.ts`, `src/services/chat/{WorldChatService,SupabaseWorldChatService}.ts`, `src/components/world/{WorldShardHudBar,PlayerInspectPopover}.vue`, `game/supabase/migrations/*` *(tới `202611200001`)*, `game/tools/map-creation-studio/*`

---

## 1. Hiện Trạng Code Thật & Kiến Trúc Backend 2 Tầng (`Dedicated VPS + Supabase`)

### 1.1. Hiện trạng cần nâng cấp trên `master` (`08e321d61`)
Audit xác nhận Multiplayer v3.0 trên `master` mới chỉ chạy **trong RAM cục bộ (offline mock)** và chưa có mạng thật:
- `WorldExplorationSurface.vue:3030-3060` khởi tạo `WorldMultiplayerClientService` kèm `InMemoryMultiplayerTransportHub` và **chưa gọi `connectAndHandshake()`**, nên `handleSelectShard()` luôn rơi về `local_session`.
- `AuthoritativeGameServer.ts` mới là class TS trong `src/server/`, chưa có host WebSocket chạy thật; `PlayerInspectPopover.vue` chưa có bất kỳ `import` nào trong `src/`; `game/supabase/migrations/` hiện mới chỉ có bảng/RPC cho Save CAS, `world_chat` (HTTP poll), và `world_kill_reward_ledger`.

### 1.2. Kiến trúc Hybrid đã chốt (Quyết định B — Thuê VPS riêng + Supabase)

| Hạ tầng | Trách nhiệm độc quyền | Lý do kiến trúc |
|---|---|---|
| **Tầng 1: Dedicated VPS (Authoritative WebSocket Game Server)** | - Nâng cấp `AuthoritativeGameServer.ts` thành server WebSocket thật qua transport `WebSocketMultiplayerTransport` (thay `InMemoryMultiplayerTransport.ts`).<br>- Đồng bộ Shard 2.5D thời gian thực (`250ms` pose, lease `45s`, viewport `1.2×`), Co-op Bí Cảnh 3 người, Tỷ Thí 1v1.<br>- Khóa tranh đoạt **Điểm Tài Nguyên Hiếm `Shared`** theo Shard.<br>- Trọng tài hitbox/sát thương thời gian thực cho **PvP Cướp Tiêu + Truy Nã Tử Vong**. | Supabase Postgres/Realtime không đủ tốc độ và độ tin cậy anti-cheat để phân xử hitbox 20Hz–60Hz, khóa mỏ hiếm tranh đoạt hay PvP Cướp Tiêu thời gian thực. |
| **Tầng 2: Supabase (Postgres + Auth + RPC)** | - Auth & Cloud Save CAS **`v100+`** (`checkpoint_character_save_cas` + `public._check_save_payload`).<br>- **Chợ Ký Gửi nguyên tử (`10%` thuế Ngân Lượng)** (`10–15` ô, `48h`, phí cọc `2%`).<br>- **Server-Authoritative Outfit Gacha RPC** (Full Model Swap, tầng Tài khoản).<br>- World Chat, Bảng Xếp Hạng Boss tuần, Sổ Truy Nã Tử Vong. | Đảm bảo toàn vẹn giao dịch tài chính (`ACID`), chống nhân bản đồ/Ngân Lượng, chống sửa RNG ở client và đồng bộ xuyên phiên đăng nhập. |

---

## 2. Nâng Cấp Giao Thức Multiplayer v3.0 Khớp Thực Tế Code & Cao Võ

1. **Tư thế đồng bộ (`WorldShardTypes.ts:39-41`):** Xóa `sword_flight` và `meditate` khỏi `RemotePlayerStance`, giữ `walk | mount | peaceful | combat`. Đồng thời sửa `WorldShardTypes.ts:39-41` đang hardcode `pathwayId: 'kiem_tu' | 'phap_tu' | 'the_tu' | 'thai_huyen'` và `natalArtifactType` kiểu cũ → thay bằng **Môn Phái (`martialSectId`), Tâm Pháp Chiến Đấu đang dùng, ID Model Ngoại Trang Gacha và Danh Hiệu** để hiển thị khi nối `PlayerInspectPopover.vue`.
2. **Co-op Bí Cảnh 3 Người (`CoopArenaSessionContract.ts`):** Giữ `MAX_COOP_PARTY_SIZE = 3`, `COOP_RECONNECT_GRACE_MS = 90s`, khóa HP Boss lúc `STARTING`. **Sửa điểm vênh trên `master`:** hiện `CoopArenaSessionContract.ts:4,51,65,225,379,446` đang kiểm tra & trừ **vé vào cửa (`ticketCount` / `CoopTicketConsumptionGrant`)** → bắt buộc di cư sang **bể Thể Lực `ClaimResourcePool` (`24h`) chỉ trừ khi `CLEARED` và nhận thưởng** (đồng bộ Chương #11 & Luật WWM).
3. **Tỷ Thí 1v1 Không Chết (`DuelSessionStateMachine.ts`):** Giữ mời `20s`, đếm ngược `3s`, tối đa `180s`, **sàn `1 HP` (`DUEL_HP_FLOOR = 1`)**, hoàn trả `PreDuelVitalsSnapshot`, cooldown `60s`.
4. **Sức chứa Shard (`MAX_PLAYERS_PER_SHARD` — Đã Chốt):**
   - **Vùng Dã Ngoại / Bãi Tài Nguyên Hiếm:** **`15–20` người / Shard**.
   - **Thành Trấn / Thị Trấn An Toàn:** **`40–50` người / Shard** để tạo không khí sinh hoạt đông vui quanh Lò Rèn, Tửu Quán, Y Quán, Tiêu Cục, Chợ Ký Gửi & Sơn Môn.
5. **Giới hạn Chợ Ký Gửi (`Consignment Market` — Đã Chốt):** Tối đa **`10` ô** treo bán đồng thời / nhân vật *(mở tối đa `15` ô qua Thành Tựu/Nghề)*, thời hạn treo **`48 giờ`**, hết hạn trả về Hòm Thư Chợ (`7 ngày`); thu trước **`2%` phí đặt cọc niêm yết** chống spam giá ảo *(khấu trừ vào thuế `10%` khi bán được; mất nếu tự hủy/hết hạn)*, thanh toán hoàn toàn bằng **Ngân Lượng**.

---

## 3. PvP Cướp Tiêu (`Bật PK Cướp Tiêu` + `Sát Khí` + `Truy Nã Phạt Mức A`)

- **Cơ chế Cướp Tiêu:** Khi **Tiêu Sư (Nghề Thổ — Chương #14)** chạy chuyến **áp tiêu Manual** trên Quan Đạo bản đồ 2.5D (có thể đi cùng Tổ đội Co-op hộ tiêu), người chơi khác chỉ được bật cờ PK ngoài khu An Toàn (kèm **`3s` tụ khí báo hiệu** trước khi khai chiến, phân xử thời gian thực trên **VPS Authoritative Server**). Cướp thành công lấy **`50–60%` giá trị lô tiêu** *(phần còn lại hư hại để chặn 2 tài khoản tự dàn xếp cày tiền)*, Tiêu Sư mất tiền cọc.
- **Trừng Phạt Mặc Định (`Sát Khí` — Tên Đỏ):** Tấn công tiêu xa lập tức dính **`+100` Sát Khí**: khóa Dịch Trạm Fast Travel, Vệ Binh Thành Trấn truy đuổi / cấm dùng dịch vụ Thành Trấn an toàn, gắn dấu Đỏ công khai trên Shard. Sát Khí **chỉ giảm khi online ngoài vùng an toàn (`-10đ / 10 phút`, không tụt khi offline)**.
- **Truy Nã Tử Vong — Khóa Án Phạt Mức A (`2026-11-21`):** Treo lệnh **Truy Nã** để hiệp khách toàn server săn thưởng; khi kẻ bị Truy Nã bị đánh gục trên chiến trường sẽ chịu **Phạt Mức A** *(gắt, không xóa nhân vật)*:
  1. **Tịch thu `100%` tang vật cướp** đang giữ.
  2. **Phạt nặng Ngân Lượng** (trích phần thưởng chuyển cho Hiệp Khách hạ gục).
  3. **Áp giải vào Thiên Lao / Trọng Thương** (`debuff` giảm chỉ số trong thời gian thụ án).
- **Bảo vệ người chơi thường:** Thành trấn là khu an toàn; ngoài Tỷ Thí 1v1 đồng thuận và cơ chế Cướp Tiêu / Truy Nã có trừng phạt ở trên, dã ngoại không cho PK phá người chơi đang cày bình thường.

---

## 4. Công Cụ Nội Bộ `Map Creation Studio` (R1 Đã Có Trên `master` → Lộ Trình R2/R3)

- **Chính xác hóa hiện trạng trên `master` (`08e321d61`):**
  - Nhánh `origin/feat/map-creation-studio` chỉ còn 2 file tài liệu đặc tả cũ; **bộ công cụ Map Creation Studio R1 hoàn chỉnh (`game/tools/map-creation-studio/`, `40+` file) ĐÃ được hợp nhất thẳng lên `master` ở commit `08e321d61`** và được giữ làm **công cụ dev nội bộ (tách khỏi bundle phát hành người chơi)**.
- **Mở rộng Schema Export (`R2 / R3` trên `CompiledMapRuntimeBundle` tại `bundleTypes.ts:85-107`):**
  - Hiện R1 mới chỉ compile dữ liệu điều hướng (`projectedWalkSurfaces`, `projectedObstacles`, `connectorCorridors`, `conditionalCorridors`, `spawns`, `portals`, `staticBlockers`, `requiredRoutes`, `conditionalStates`).
  - Cần bổ sung thêm exporter cho các lớp dữ liệu Cao Võ trong đợt tái tạo bản đồ từ kho asset phiên [6b238796-fd6f-4979-b257-1cbd6aafb3d5](conversation://6b238796-fd6f-4979-b257-1cbd6aafb3d5):
    1. **`walkableSurfaces` & `walkableObstacles`** đồng bộ 100% với `WorldZoneGroundManifest.ts` (Chương #2).
    2. **Điểm `Dịch Trạm`** (`unlockedRelayStationIds` kiểu WWM).
    3. **Khu `Thị Trấn / NPC`** (Lò Rèn, Y Quán, Tửu Quán, Tiêu Cục, Thương Hội, Chợ Ký Gửi).
    4. **Khu `Sơn Môn Môn Phái`** cho từng phái Kim Dung (Chương #17).
    5. **Điểm tài nguyên `Shared` Thường (`unlimited`) & Hiếm (`contested`)** khóa theo 5 Nghề Ngũ Hành (Chương #14).
    6. **Bậc khu vực (`zoneTierIndex`)** để suy ra **`K_zone` hàm mũ `×10`** cho hệ Rating & Giáp động (Chương #10).
    7. **Tuyến `Quan Đạo` cho Tiêu Sư & vùng tranh đoạt Cướp Tiêu**.
