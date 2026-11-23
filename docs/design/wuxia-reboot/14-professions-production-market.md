# Chương #14 — Ngũ Hành 5 Nghề Cao Võ, Tài Nguyên Chung Bản Đồ & Chợ Ký Gửi

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — đồng bộ Bảo Thạch tinh gọn Trợ Rèn & Khảm Chỉ Số, xóa Nghề #8 `linh`, sửa cap `market_sale` & `UTC+0`, VPS + Supabase)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/profession/{ProfessionSystem,UnifiedSubclassSystem,ProfessionGrade}.ts`, `src/core/artisan/ArtisanSystem.ts`, `src/core/alchemy/{AlchemySystem,ManualAlchemySystem}.ts`, `src/core/miner/{MinerSystem,MiningMatch3Engine}.ts`, `src/core/logger/{LoggerSystem,WoodcuttingMinigame,ForagingMinigame}.ts`, `src/core/herbalist/{SpiritFieldSystem,HerbCareMinigame,SpiritVeinMinigame,HerbalistTypesAndRng}.ts`, `src/core/world/SharedResourceWorld.ts`, `src/core/economy/SpiritStoneLedger.ts`; module gỡ bỏ hoàn toàn: `src/core/linh/SpiritSeekerSystem.ts` *(1.616 dòng)* + `GameManagerSpiritSeekerOps.ts`, `src/core/talisman/*`, `src/core/formationMaster/*`, các chợ P2P local (`HerbMarketSystem`, `AlchemyCommissionSystem`, `ArtisanCommissionMarket`) và vòng auto vô hạn (`runAutoAlchemy`, `settleAutomaticProduction`)

---

## 1. Hợp Nhất Về Đúng `5` Nghề Ngũ Hành (Xóa Bỏ Nghề #8 `linh` & Gộp `Dual Authority`)

### 1.1. Xử lý tàn dư kiến trúc Nghề trên `master`
1. **Xóa hoàn toàn Nghề #8 `linh` (`Tầm Linh Sư` — Quyết định D):** Gỡ bỏ trọn vẹn `src/core/linh/SpiritSeekerSystem.ts` (1.616 dòng), `SpiritCondensationMinigame.ts`, `SpiritTrackingMinigame.ts`, `GameManagerSpiritSeekerOps.ts`, node `DEFAULT_SPIRIT_SEEKER_WORLD_NODES` trong `SharedResourceWorld.ts:19-22`, và chứng từ `NgungLinhSettlementProof` trong `SpiritStoneLedger.ts:145,674`.
2. **Xóa `talisman_master` và `formation_master`** (đồng bộ Chương #12).
3. **Hợp nhất `Dual Profession Authority` thành 1 nguồn duy nhất:** Trên `master` đang chạy song song 2 hệ thống: `ProfessionSystem.ts` (`player.professions` cho học cả 8 nghề Lv1–12 và phát `fire/metal/water/wood/earthAffinity` vào `StatCalculator.ts:149-199`) và `UnifiedSubclassSystem.ts` (`player.subclassState` chỉ cho 1 nghề hoạt động Lv1–9). Sang v2, **hợp nhất về duy nhất 1 `WuXingProfessionSystem`** nối trực tiếp với **Ô 3 — Tâm Pháp Nghề**: mỗi nhân vật tại một thời điểm chỉ mang **1 Tâm Pháp Nghề duy nhất**, đổi nghề giữ nguyên toàn bộ tiến độ nghề cũ + cooldown tuần theo `utcWeekBucket`.

### 1.2. Bảng 5 Nghề Ngũ Hành & Trạng Thái Code Minigame Thực Tế

| Hành | Nghề Cao Võ | Địa điểm 2.5D | Chế độ Auto hữu hạn (xong tự dừng) | Chế độ Manual (Minigame / Thực chiến) — Kèm Nợ Code Thật | Đầu ra độc quyền trên Chợ Ký Gửi |
|---|---|---|---|---|---|
| **Kim (金)** | **Thiết Tượng** *(Rèn + Đào Khoáng)* | Mỏ khoáng bản đồ + **Lò Rèn** thị trấn | Đặt mẻ nung phôi / đào khoáng theo phiên đồng hồ thực, xong dừng. | `MiningMatch3Engine.ts` *(nối mạch khoáng)* + **bổ sung mới timed auto-mining (`MinerSystem.ts` chưa có) & rèn canh nhịp búa (`ArtisanSystem.ts:331` hiện chỉ là RNG tức thì, chưa có minigame búa và đang móc vào `FormationEngravingService.ts:405`)*. | **Trang Bị 7 ô (gồm Yên/Thú Cưỡi cơ bản), 12 Bộ Trang Bị, Phôi Binh Khí, Tẩy/Tinh Luyện, Công Cụ Nghề** & vật tư Đúc Thần Binh. |
| **Mộc (木)** | **Lâm Nông** *(Trồng Trọt + Chặt Cây)* | Rừng nguyên sinh + **Nông Điền / Dược Viên** ven trấn | Gieo hạt nông sản & thảo mộc nền chín theo đồng hồ thực (`SpiritFieldSystem.ts`); đốn gỗ theo phiên (`LoggerSystem.ts` có chế độ `'quick'`). | Dùng `WoodcuttingMinigame.ts`, `ForagingMinigame.ts`, `HerbCareMinigame.ts` *(và `SpiritVeinMinigame.ts` đang nằm ở `SpiritFieldSystem.ts:19-34`)*. | **Gỗ & Than nhiên liệu** *(Kim/Thủy/Hỏa/Thổ)*, **Nông sản / Lương thực & Thảo mộc nền**. |
| **Thủy (水)** | **Y Sư** *(Hái Dược Hiếm + Bào Chế Y Dược)* | Dược Sơn / Suối Linh + **Y Quán / Dược Phô** thị trấn | Ủ/sắc mẻ đan dược theo phiên đồng hồ thực (`AlchemySystem.ts`, **xóa `runAutoAlchemy` tự lặp vô hạn**). | Tầm hái dược thảo quý + minigame canh văn hỏa/vũ hỏa (`ManualAlchemySystem.ts`). | **Đan Luyện Thể 4 Chương, *Thông Mạch Đan* / *Tinh Hoa Bảo Thể* (Bát Mạch), thuốc hồi/giải độc/trị thương**, *Dược Thủy* (Mộc), *Nước Tôi Thép* (Kim), *Dược Dẫn* (Hỏa). |
| **Hỏa (火)** | **Trù Sư / Tửu Sư** *(Ẩm Thực & Ủ Rượu)* | **Tửu Quán / Khách Điếm** thị trấn | Ủ Mỹ Tửu / nấu lương khô theo phiên đồng hồ thực, chín xong dừng. | Minigame **Canh Bếp & Nêm Gia Vị** *(tái dụng cấu trúc canh nhiệt độ/nhịp độ)*. | **Đồ Ăn Thức Uống & Mỹ Tửu** tăng tốc **Cảm Ngộ**, cộng Ngũ Căn & buff 2.5D; **Lương Khô / Rượu Trợ Lực** cho Tiêu Sư. |
| **Thổ (土)** | **Tiêu Sư** *(Vận Tiêu / Hộ Tiêu 2.5D)* | **Tiêu Cục** thị trấn + **Quan Đạo** 2.5D | Gửi tiêu thường đi đường vòng theo giờ thực (giới hạn lượt ngày + tiền cọc), tới đích chờ nghiệm thu. | Tự **áp tiêu đi bộ xuyên bản đồ 2.5D** *(khóa Dịch Trạm)*, thực chiến chống sơn tặc & **PvP Cướp Tiêu** (Chương #16). | **Ngân Lượng, Bảo Thạch (Trợ Rèn & Khảm Chỉ Số), Thiên Tài Địa Bảo & Đặc Sản Ngoại Vực** *(cho 4 nghề kia nâng đồ đỉnh cao)*. |

---

## 2. Quan Hệ Cung – Cầu Chéo & Luật `0 Thể Lực` Tuyệt Đối

```mermaid
flowchart LR
    Moc["Mộc: Lâm Nông<br/>(Gỗ/Than, Nông sản, Thảo mộc nền)"]
    Hoa["Hỏa: Trù Sư / Tửu Sư<br/>(Đồ ăn & Mỹ tửu tăng Cảm Ngộ, Lương khô)"]
    Tho["Thổ: Tiêu Sư<br/>(Bảo Thạch, Thiên Tài Địa Bảo, Đặc sản ngoại vực)"]
    Kim["Kim: Thiết Tượng<br/>(Trang Bị 7 ô, Công Cụ Nghề, Giáp Xe Tiêu)"]
    Thuy["Thủy: Y Sư<br/>(Đan Luyện Thể/Bát Mạch, Thuốc, Dược Thủy/Dẫn)"]

    Moc -->|"Nông sản & Củi than"| Hoa
    Moc -->|"Than nung lò"| Kim
    Moc -->|"Thảo mộc nền & Than"| Thuy
    Moc -->|"Gỗ đóng thùng/xe"| Tho

    Hoa -->|"Lương khô & Mỹ tửu"| Tho
    Hoa -.->|"Đồ ăn tăng Cảm Ngộ (Toàn server)"| Kim

    Tho -->|"Huyền thiết & Bảo Thạch"| Kim
    Tho -->|"Gia vị tuyệt phẩm"| Hoa
    Tho -->|"Dược liệu cổ"| Thuy
    Tho -->|"Hạt giống cổ"| Moc

    Kim -->|"Trang bị 7 ô & Giáp Xe Tiêu"| Tho
    Kim -->|"Rìu / Cuốc"| Moc
    Kim -->|"Lò / Liềm dược"| Thuy
    Kim -->|"Nồi / Chảo bếp"| Hoa

    Thuy -->|"Dược Thủy dưỡng đất"| Moc
    Thuy -->|"Nước tôi thép"| Kim
    Thuy -->|"Dược Dẫn (Dược Thiện)"| Hoa
    Thuy -->|"Thuốc hồi / Giải độc"| Tho
```

- **Chống tắc nghẽn:** Công thức cấp cơ bản tự xoay từ điểm tài nguyên vô hạn & Thương Hội NPC; thành phẩm cao cấp, đồ Bộ `[2,4,6]`, Dược Thiện và tuyến Tiêu Hiểm Địa buộc người chơi mua bán nguyên liệu chéo qua Chợ Ký Gửi.
- **Nghề nghiệp KHÔNG tốn Thể Lực:** Khai thác, chế tác, nấu ăn và áp tiêu giới hạn bởi nguyên liệu, đồng hồ chín và tiền cọc/lượt tiêu — tuyệt đối không trừ **Thể Lực** (`ClaimResourcePool.ts`).

---

## 3. Chợ Ký Gửi Duy Nhất (`Consignment Market Only`), Thuế `10%` & Sửa Lỗi `SpiritStoneLedger.ts`

1. **Tiền tệ & Chuẩn hóa đồng hồ ngày (`SpiritStoneLedger.ts`):**
   - Chuyển đổi *Linh Thạch* thành **Ngân Lượng / Bạc**.
   - **Sửa 2 lỗi nghiêm trọng phát hiện từ audit `08e321d61`:**
     - **`market_sale` đang bị kẹp trần thu nhập ngày (`GENERAL_CAPPED` = `200 / 500 / 1,000 / 2,500` ở `SpiritStoneLedger.ts:58,88-99`):** Mọi tiền bán hàng vượt trần bị đẩy vào `PendingSpiritStoneCredit` — nếu giữ nguyên sẽ bóp chết Chợ Ký Gửi! Bắt buộc tách **`market_sale` khỏi trần ngày `GENERAL_CAPPED`** (thu nhập từ bán hàng Chợ Ký Gửi không bị cap ngày, chỉ chịu **thuế `10%`**!).
     - **Thống nhất múi giờ Reset (`SpiritStoneLedger.ts:17-18`):** Đổi đồng hồ reset `Asia/Ho_Chi_Minh (UTC+7)` của Ledger sang **`utcDayBucket` (`UTC+0`)** để đồng bộ 100% với `GameClock`, `DungeonSystem`, `WorldEncounterAdapter` và `RecurringSchedule`.
2. **Chợ Ký Gửi Toàn Server trên Supabase (`Consignment Market Only`, Thuế `10%`):**
   - **Gỡ bỏ toàn bộ chợ P2P nội bộ cũ:** `HerbMarketSystem.ts` (đang đặt thuế 5%), `AlchemyCommissionSystem.ts`, `ArtisanCommissionMarket.ts`, `FormationMasterSystem.ts` — thay bằng duy nhất **Chợ Ký Gửi nguyên tử trên Supabase** với **thuế cố định `10%`** hút Ngân Lượng chống lạm phát, có giới hạn số ô treo & thời hạn treo bán (Chương #16).
3. **Thương Hội NPC (Phao cứu sinh):** Chỉ bán vật phẩm/phôi cơ bản phẩm chất thường với giá cao hơn chợ người chơi; tuyệt đối không bán đồ Bộ hay đặc sản hiếm.

---

## 4. Luật Tài Nguyên Trên Bản Đồ 2.5D (Chuyển Lên VPS Authoritative Shard Server)

- **Thực trạng trên `master`:** `SharedResourceWorld.ts` hiện được khởi tạo ở `GameManager.ts:690` trong bộ nhớ trình duyệt cá nhân và lưu trong save riêng từng người chơi (`saveTypes.ts:245`) — hoàn toàn chưa phải Shared World thật!
- **Quyết định v2 (theo Quyết định B — Dedicated VPS + Supabase):**
  1. **Khóa tương tác theo Tâm Pháp Nghề:** Chỉ người chơi đang mang **Tâm Pháp Nghề** tương ứng (trong 5 Nghề Ngũ Hành) mới tương tác/khai thác được điểm tài nguyên của nghề đó trên bản đồ 2.5D (`0` Thể Lực).
  2. **100% Tài Nguyên Là `Shared`:**
     - **Điểm tài nguyên thường (`Shared / Unlimited`):** Sinh sản lượng nền ổn định, không tranh đoạt.
     - **Điểm tài nguyên hiếm (`Shared / Tranh đoạt`):** Do **Dedicated VPS WebSocket Server** giữ khóa khai thác và đồng hồ hồi sinh theo từng Shard, ngăn chặn 2 người chơi cùng khai thác đúp cùng một mỏ hiếm (Chương #16).
