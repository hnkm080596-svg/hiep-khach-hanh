# 14 — `6` Lục Nghệ (`Cầm Đài` 6 Làn · `Kỳ Bàn` 15×15 Caro), `Hộ Tiêu PvE` 3D & Chợ P2P Supabase (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat` | **Tham chiếu code:** `src/core/homestead/{SixArtsHomesteadModule,CamDaiRhythmEngine,KyBanGomokuEngine}.ts`, `src/core/convoy/ConvoyEscortRuntime.ts`, `src/components/convoy/EscortAgencyModal.vue`, `src/core/profession/`, `src/services/supabase/SupabaseConsignmentService.ts`, `src/core/economy/SilverLedger.ts` | **Liên chương:** [01 — Ba Quỹ & Save Schema v3](./01-core-loop-time-save.md), [09 — Điều Kiện Mở Nút DAG & `6` Xuất Thân](./09-node-tree-hanhdao-talents.md), [12 — `Chiến Bào Phổ` 6 Ô, Thương Hội `28` Món & Bảo Thạch `3→1`](./12-equipment-sets-gems-bag.md), [14A — 16 Thảo Dược Thật & Lò Đan / Độc Thất](./14a-herbs-planting-alchemy-poison.md), [15 — Khung NPC 5-Port & Chương 0](./15-quests-gacha-achievements-audio.md), [20 — Vân Tê Đảo 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Luật Luyện Nghề Thật Trên `6` Lục Nghệ (`0 → 200`, Quỹ `Hoạt Lực 240`) (`v3.2`)

> **Bất biến `v3.2` (`#3, #15, #16, #17`):** **Xóa bỏ 100% nút "Tu Luyện Nghề" giả / click trạm cộng EXP rỗng!** Mọi nghề chế tác (`Công Tượng`, `Y Thuật`, `Độc Thuật`, `Tửu Nghệ`) **CHỈ nhận EXP khi chế tác ra thành phẩm thật** (tiêu `Hoạt Lực` + nguyên liệu thật tại thời điểm nhận thành phẩm; `0` phí nếu hủy; `0` Ô Tâm Pháp Nghề; `0` cooldown đổi nghề).

| STT | Lục Nghệ (`SixArtId`, `0..200`) | Nguyên Liệu & Nguồn Đầu Vào (`Hoạt Lực`) | Hoạt Động Thật & Thành Phẩm Chế Tác (`v3.2`) | Vai Trò Trong Võ Học & Thực Chiến |
|---:|---|---|---|---|
| **1** | **`cong_tuong` — Công Tượng** | Khoáng thạch, Phôi rèn, **Tơ Tằm / Lụa Tuyết** (từ Nuôi Tằm), Ngân Lượng, **10 Bảo Thạch (`Đá Trợ Rèn`)** | **Rèn & may trang bị thật** (chọn **Ô `1..6` + Bậc Cảnh Giới + `Đá Trợ Rèn` tùy chọn** → ra trang bị mới kèm **12 Bộ v3.2 ngẫu nhiên** & `forgeUsesRemaining` → **nguồn duy nhất cộng EXP Công Tượng**); Hợp Ngọc **`3 → 1`** (`Tier 1..4`), Cường hóa/Tẩy/Tinh (`0` EXP; **0 Độ Bền**). | Tăng **`Uy Lực Vũ Khí`** & nguồn duy nhất tạo đồ (`0 equipmentRolls`), cung hàng cho **Chợ P2P**. |
| **2** | **`y_thuat` — Y Thuật (`Lò Đan`)** | **12 Dược Thảo thật** trồng tại **`6` ô cố định `Vườn Trồng`** Vân Tê Đảo (`0` EXP khi thu hoạch) & hái 3D ngoài map ([14A](./14a-herbs-planting-alchemy-poison.md)) | **Luyện Đan thật tại `Lò Đan`** (tiêu `Hoạt Lực` + thảo dược thật → **cộng EXP Y Thuật**): Đan hồi HP/MP dùng trong trận có CD, Thuốc giải độc/buff, Đan `Lục Căn` vĩnh viễn (`usableInCombat: false`, trần đời `0/12`). | Trị liệu, sinh tồn trong chiến đấu (đan hồi phục hợp lệ dùng được khi `inCombat === true`) & cung hàng Chợ P2P. |
| **3** | **`doc_thuat` — Độc Thuật (`Độc Thất`)** | **4 Độc Thảo thật** (*Phụ Tử, Ô Đầu, Đoạn Trường Thảo, Mạn Đà La* — [14A](./14a-herbs-planting-alchemy-poison.md)) | **Chế Độc thật tại `Độc Thất`** (tiêu `Hoạt Lực` + độc thảo thật → **cộng EXP Độc Thuật**): Độc tẩm binh khí & Ám độc chiến đấu dùng trong trận có CD. | Tăng uy lực **Độc**, buff sát thương/khống chế chiến đấu & mở bí kíp Độc gia. |
| **4** | **`tuu_nghe` — Tửu Nghệ (`Tửu Phường`)** | **4 Nông Sản trồng thật** (*Cao Lương, Gạo Nếp Giang Nam, Thanh Mai Đào Hoa, Lá Dâu Tằm*) + Thảo Dược | **Ủ 6 loại Danh Tửu thật tại `Tửu Phường`** (*Thiêu Đao Tử, Nữ Nhi Hồng, Trúc Diệp Thanh, Đỗ Khang Tửu, Hầu Nhi Tửu, Túy Sinh Mộng Tử*) → **cộng EXP `Tửu Nghệ`**! Uống Danh Tửu có **`60s` hồi chiêu**, `0` Tâm Đắc tức thì, kích hoạt **buff `+8%..32%` Chu Thiên trong `30 phút` (`1,800s`)** (áp dụng cả online lẫn time-weighted offline) + hồi Tâm Trạng + buff chiến đấu. *(Câu Cá gồm **5 loài cá `isMeat: true`** — Thiếu Lâm Xuất Gia bị cấm ăn `sect_precept_blocks_meat`, vẫn bán lấy Bạc được; Câu Cá & Nuôi Tằm **`0` EXP Lục Nghệ trực tiếp**, tỉ lệ chỉ phụ thuộc `Phúc Duyên 0..100`!)* | Khuếch đại tốc độ Chu Thiên `30m`, hồi **Tâm Trạng (`1.20×` Dưỡng Thành)**, buff chiến đấu (Thiếu Lâm Xuất Gia cấm rượu & cá mặn) & cung hàng Chợ P2P. |
| **5** | **`cam_nghe` — Cầm Nghệ (`Cầm Đài`)** | **`Cầm Đài`** tại Vân Tê Đảo (`8h` CD, **`15 Hoạt Lực`**) | **Minigame `Nhã Vận Cổ Cầm` (`CamDaiRhythmEngine.ts` / `CamDaiMinigameModal.vue`):** `3` bậc độ khó (**`Sơ Cấp` mặc định `4` dây giữa `D · F \| J · K` nốt đơn êm ái**, `Trung Cấp` & `Cao Thủ` mở đủ `6` dây `S · D · F \| J · K · L` kèm dải lụa giữ `hold` & hợp âm *Song Âm* `isChord`), `5` bản nhạc (`bgm001/002/004/007/012`) kèm nhạc đệm đồng bộ; scale thưởng theo hạng `C..S` kẹp sạch trong **`60..90` EXP `cam_nghe`** & **`14..24` Tâm Trạng** (bảo đảm sàn nền hạng `C` `60` EXP / `14` Tâm Trạng), mở khóa 1/5 BGM & `+1 amluat`! | Tăng uy lực nhánh `amluat`, cày cấp `cam_nghe`, hồi Tâm Trạng & mở nhạc giang hồ. |
| **6** | **`ky_nghe` — Kỳ Nghệ (`Kỳ Bàn`)** | **`Kỳ Bàn`** tại Vân Tê Đảo (`8h` CD, **`15 Hoạt Lực`**) | **Minigame Cờ Ngũ Tử / Caro `15×15` (`KyBanGomokuEngine.ts` / `KyBanCaroModal.vue`):** Đấu AI bàn `15×15`; bảo đảm sàn nền **`60` EXP `ky_nghe` / `14` Tâm Trạng** khi thua/nhận thua, hòa **`72 / 18`**, thắng **`90 / 22`**, `+1 amkhi` & `wuXingRoll01` (`0..1`) cộng **`+0..2` `Ngộ Tính`**! | Tăng `amkhi`, cày cấp `ky_nghe`, cộng **`Ngộ Tính`** tăng tốc Cảm Ngộ & mở điều kiện tuyệt học. |

### Quy Chuẩn Vân Tê Đảo `6` Ô Cố Định, Thảo Dược Thật & Sạch Drop Cũ (`#3, #15, #16`)
1. **Vân Tê Đảo `6` Ô Trồng Cố Định (`plot_1..plot_6`) — Không Có Cấp Đảo & Không Có Cuộn Ẩn Sĩ Ma:** Toàn bộ 17 trạm chức năng trên Vân Tê Đảo mở ngay lập tức (`homesteadLevel = 1`, hiệu suất phẳng `1.0`, `upgradeHomesteadLevel` trả về `island_has_no_level`); **xóa sạch `HERMIT_SCROLL_SIX_ARTS_MILESTONES` và các ID `an_si_*` ma**!
2. **Xóa sạch thảo dược/drop giả:** Cấm tuyệt đối mọi item placeholder Tu Tiên (`ngu_hanh_tinh_hoa`, `tuy_co_ngoc_gian`, `giay_vo_kinh`, `huyet_tinh_thach`, `tinh_hoa_bao_the`, `hat_giong_luong`, `luong_kho_chien_tieu`, `my_tuu_ngo_dao`). Toàn bộ **16 loài thảo dược thật + 4 nông sản**, 18 điểm thu hoạch thế giới (`0` EXP nghề cũ), và công thức `Lò Đan` / `Độc Thất` được khóa tại **[Phụ Lục 14A](./14a-herbs-planting-alchemy-poison.md)**.
3. **Đồng bộ `IslandStationModal` & `Hộ Tiêu PvE` 3D (`ConvoyEscortRuntime.ts` / `EscortAgencyModal.vue` — `v3.3`):**
   - Mọi trạm luyện trên Vân Tê Đảo đọc trực tiếp `layer0BaseStats` & `layer0WeaponMasteries` thật từ Save; payload minigame `play_cam_dai` / `play_ky_ban` được clamp cứng `[14..24]` Mood, `[60..90]` EXP và `[0..1]` `wuXingRoll01` trong `SixArtsHomesteadModule.ts`.
   - **Hộ Tiêu PvE 3D (`100% PvE`, mở qua Tổng Tiêu Đầu Trấn Nam hoặc nút Tiêu Cục tại Thủy Vân / Trung Châu / Ô Nham):** Gồm **`3` tuyến Quan Đạo** (`CONVOY_ESCORT_ROUTES`):
     1. **`convoy_tier_normal`** (*Thường Tiêu Giang Nam*, Hậu Thiên): `town_gia_hung → road_so_cap_giang_nam → town_lac_duong` · `30 Hoạt Lực` · Xe `1,200` HP · `2` đợt × `2` Sơn Tặc · Thưởng gốc `180` Bạc.
     2. **`convoy_tier_precious`** (*Trân Bảo Tiêu Trung Nguyên*, Tiên Thiên): `town_gia_hung → road_so_cap_giang_nam → town_lac_duong` · `50 Hoạt Lực` · Xe `1,800` HP · `3` đợt × `3` Sơn Tặc · Thưởng gốc `360` Bạc.
     3. **`convoy_tier_secret_ledger`** (*Mật Sổ Tiêu Thất Bàn*, Tông Sư): `town_lac_duong → road_hiem_dia_tay_nam → town_hac_thuy` · `70 Hoạt Lực` · Xe `2,600` HP · `3` đợt × `3` Sơn Tặc · Thưởng gốc `620` Bạc.
   - Bạc thanh toán tỉ lệ theo % HP còn lại của xe tiêu qua `SilverLedger`, **vỡ xe không mất cọc (`depositLost = 0`)**.

---

## 2. Thương Hội NPC (`28` Món · Chỉ Bán Bí Kíp `Võ` Hậu Thiên), Khung NPC 5-Port & Chợ Ký Gửi P2P Online (`v3.4`)

1. **Khung NPC 5-Port (Ch. #15 §2) & Thương Hội NPC (`28` Mặt Hàng — Phân Tách Tuyệt Đối `Võ` vs `Tuyệt/Trấn`):**
   - Toàn bộ NPC dịch vụ thế giới (**Thương Hội, Lò Rèn, Mã Phu, Tổng Tiêu Đầu, Trạm Dịch, Sứ Giả Sơn Môn**) vận hành qua Khung NPC 5-Port (`NpcDialogOverlay.vue`) giữ nguyên lối vào nhanh tới dịch vụ chuyên biệt.
   - **Thương Hội (`28` món — `starterMerchantCatalog.ts`):** Gồm `13` trang bị tân thủ, `4` hạt thảo dược T1, `4` nông sản/tơ, và **`7` quyển Giang Hồ Hậu Thiên tại tab `'manuals'` (`240–320` Bạc)** — chỉ bán **`5` Bí Kíp `Võ` (*Ngự Phong Kiếm Quyết* `280`, *Cuồng Phong Đao Pháp* `320`, *Huyền Âm Tiêu Pháp* `320`, *Truy Hồn Độc Tiêu* `280`, *Kim Nhạn Công* `240`) + `2` Tâm Pháp (*Huyền Âm Tâm Pháp* `320`, *Thiên Nhận Quyết* `300`)**, mở thẳng vào `xinfaV3` qua `impartHeartMethodScroll`. **Tuyệt đối KHÔNG bán `5` Bí Kíp `Tuyệt/Trấn`** (*Lăng Ba Vi Bộ*, *Mãn Thiên Hoa Vũ*, *Bạo Vũ Lê Hoa Châm*, *Thất Luật Đoạn Hồn Tiêu*, *Bích Hải Triều Sinh Khúc* — chỉ rơi tại Rương Bí Cảnh & Kỳ Ngộ `RQ-LEG-01..05`).
   - **Đồng nhất giá hiển thị = giá thanh toán (`MerchantPricing.ts`):** Giá niêm yết phản ánh chính xác `100%` giá trừ Bạc thực tế sau khi áp mọi hệ số:
     - **`Xuất Thân Thương Gia`:** Miễn phụ phí / **giảm `-10%` giá mua Thương Hội NPC**.
     - **Ưu đãi Môn Phái (`merchantPriceHook`):** `Võ Đang -5%`, hiển thị đúng nhãn miễn thuế / chính sách của `sect_ngu_doc` khi liên quan.
     - Khóa bất biến chống arbitrage: **`NPC_sell_price <= 0.50 * NPC_buy_price`**.
2. **Chợ Ký Gửi P2P Trực Tuyến 1-Ví Thống Nhất (`SupabaseConsignmentService` — Khóa Ở Chế Độ Guest!):**
   - **Xóa sạch đơn NPC giả & lỗ hổng tự hoàn bạc `92%` cục bộ!**
   - **Chế độ Online (đã đăng nhập Supabase — `202612040002_wuxia_unified_market_wallet_v3_2.sql`):** Giao dịch **100% P2P giữa người chơi thật** thông qua **1 Ví Bạc thống nhất (`player_wallets` ↔ `slices.equipment.silver`)**:
     - **`sync_unified_player_wallet_v3`:** Đồng bộ Bạc PvE cục bộ lên `player_wallets` (trần khởi tạo lần đầu `3,500`, trần nạp delta PvE `5,000`/UTC-day, tự hạ khi tiêu Bạc tại NPC cục bộ để chống in bạc/double-spend).
     - **Các RPC P2P nguyên tử trả về `walletSilver` chuẩn:** `create_consignment_listing_v3`, `purchase_consignment_listing_v3`, `claim_market_mail_v3`, và **`cancel_consignment_listing_v3`** (cho phép người bán hủy đơn đang treo: mất `2%` phí cọc và nhận lại hàng qua thư `expired_return`).
     - **Số ô ký gửi mở rộng theo Thành Tựu (`3..8` ô):** Mặc định `3` ô, cộng thêm từ Thành Tựu tối đa `8` ô (`resolveOnlineConsignmentMaxSlots`).
     - **`0` trần `1,500`/ngày cho P2P:** Giao dịch P2P Online đối soát trực tiếp `walletSilver` mà **KHÔNG** bị kẹp bởi `homesteadExportQuota` (`1,500`/ngày).
   - **Phí & Đặc Quyền Xuất Thân:** **Thuế sàn `10%`**, **phí cọc `2%`** (`deposit_rate_bps = 200`, hoàn khi khớp lệnh, mất nếu hủy/hết hạn `48h`). Riêng **`Xuất Thân Thương Gia` được miễn phí cọc (`0% deposit`)**!
   - **Chế độ Khách (`Guest` / Local):** Tab **`Chợ Ký Gửi` bị khóa hoàn toàn** kèm thông báo tiếng Việt rõ ràng yêu cầu đăng nhập tài khoản Online để giao dịch P2P.
3. **Hàng Rào Chống Lạm Phát, Chống In Bạc & Bồn Xả Bạc:**
   - **Tiền kiểm P0 (`useWorldM4Controller.ts`):** Kiểm tra sở hữu vật phẩm/số lượng, chỗ trống túi + overflow và số dư Bạc TRƯỚC khi gọi `createListing`, `purchaseListing`, hoặc `claimMarketMail` (nhận trang bị), đồng thời kiểm tra giá trị trả về của `reconcileOnlineMarketDelivery` (0 cộng đúp).
   - **`SilverLedger` + `FIFO Silver Escrow` (`5×` hạn mức ngày, hạn `14 ngày`):** Áp cho mọi nguồn Bạc PvE (quái, Hộ Tiêu PvE, `dissolveBagEquipment`).
   - **Bồn xả Bạc:** Mở trang **`Chiến Bào Phổ`** (`+1` trang/Cảnh Giới), nâng cấp **Ngựa tại `Mã Phu`**, Rèn/Cường hóa/Tẩy/Tinh Luyện, Thuế Chợ `10%` + Cọc `2%`.
   - **Chặn đồ `Bound`:** Chặn ký gửi vật phẩm `isBound: true` ở cả Core lẫn SQL RPC.

---

## 3. Hợp Đồng Save `v3.2` (`sixArtsHomestead` trong `01-core-loop-time-save.md §3.1`)

- `sixArts: Record<'cong_tuong' | 'y_thuat' | 'doc_thuat' | 'tuu_nghe' | 'cam_nghe' | 'ky_nghe', { score: number; exp: number }>` (`0 <= score <= 200`).
- **`plots[6]` (`plot_1..plot_6` cố định)** lưu ID của **16 thảo dược thật + 4 nông sản** (`14A`); `homesteadLevel: 1` (không có cấp đảo), `unlockedHermitScrollIds: []` (lọc sạch `an_si_*` ma).
- **`musicChessPavilion`** lưu **`camDaiNextAvailableAtMs`**, **`kyBanNextAvailableAtMs`** (`8h` cooldown bền vững, tiêu `15 Hoạt Lực`, thưởng `60..90` EXP & `14..24` Tâm Trạng), `unlockedBgmTrackIds` (`5` bản nhạc), `selectedBgmTrackId`.
- Quản lý chung với `permanentFoodStatGained`, `dailyHomesteadExportSilver`, `exportDayBucket`, `dailyCoopVisitRewardCount`, `visitDayBucket`, `dailyPveConvoyCount`, `convoyDayBucket`, và `activePveConvoyState`.
