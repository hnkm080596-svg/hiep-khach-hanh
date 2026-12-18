# Phụ Lục 02A — Quy Hoạch Đại Thế Giới: `11` Zone Live → `26` Zone Tổng Thể & `4` Quan Đạo PvE (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `src/core/world/`, `src/data/world/`, `tools/map-creation-studio/` | **Liên chương:** [02 — Bản đồ & Dịch Trạm](./02-world-portals-resources-map.md), [11 — Quái & Quỹ Thể Lực](./11-enemies-dungeons-drops-stamina.md), [14 — 6 Lục Nghệ & Hộ Tiêu PvE](./14-professions-production-market.md), [16 — Solo-First & Supabase](./16-multiplayer-and-map-studio.md), [17 — 5 Môn Phái](./17-martial-sects-kim-dung.md), [19 — Dưỡng Thành & 59 NPC](./19-duong-thanh-tale-of-wuxia.md), [20 — Tiểu Viện Gia Viên 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Quy Hoạch `5` Thành Trấn, `tieu_vien_gia_vien` & Lộ Trình `11 → 26` Zone

> **Phân tách rõ Đợt triển khai (`v3.1.1` — đóng `P0-10`):**
> - **Đợt 1 Live (`11` Zone WS3D đã dựng + `2` Instance 3D):** `town_gia_hung`, `town_lac_duong` *(chuẩn hóa `zoneTierIndex = 1` Tiên Thiên `cap 120`!)*, `town_hac_thuy`, `road_so_cap_giang_nam`, `road_hiem_dia_tay_nam`, `5` Sơn Môn (`thieu_lam`, `vo_dang`, `ngu_doc`, `dao_hoa_dao`, `cai_bang`), `1` vùng dã ngoại tập sự + **`tieu_vien_gia_vien`** (`category: 'homestead'`) & **`arena_breakthrough_dais`** (`BreakthroughTrial`).
> - **Đợt 2 Mở Rộng (`+15` Zone = `26` Zone tổng thể):** Bổ sung `town_to_chau`, `town_tuong_duong`, `road_trung_cap_trung_nguyen`, `road_kinh_so_chinh_dao`, và đủ `10` vùng dã ngoại `wild_*`. *(Trước khi Đợt 2 ra mắt, các cổng trên `road_so_cap_giang_nam` / `road_hiem_dia_tay_nam` nối trực tiếp tới 5 Sơn Môn & 3 Thành Trấn Đợt 1.)*

| # | ID & Tên Vùng Trung Tâm | Đợt | Bậc Cảnh Giới (Trần Tứ Duy) | Dịch Trạm (`unlockedRelayStationIds`) | Sơn Môn Kết Nối & Thiên Hướng | Vai Trò & Đặc Sản Độc Quyền |
|---|---|---|---|---|---|---|
| **0** | `tieu_vien_gia_vien` *(slug `du_tien_dao`)*<br>**Vân Tê Đảo (Quê Nhà `1.B`)** | **Đợt 1** | Khởi đầu & Mọi Cảnh Giới (`category: 'homestead'`) | Cổng `homestead_entry` (Bến Thuyền ↔ **Thạch Khê Thôn / Thủy Vân**) | Hải đảo riêng tư *(nguồn `DongHaiXianZong/YouXianDao`: `LV_YXD_P` + `LV_YouXianCun_S`; mời `1–2` bạn qua `homestead_snapshots`)* | Điểm xuất phát tạo nhân vật (`1.B`), Dưỡng Thành thuần **Tale of Wuxia (`2.B`)**, Vườn Dược Match-2, Bờ Suối Câu Cá, Mỏ Vách Đá (`Match-3`), Tửu Phường, Lò Rèn, Đình Cầm Kỳ & 4 nhánh Luyện Công. |
| **1** | `town_gia_hung`<br>**Thủy Vân Trấn** | **Đợt 1** | **Hậu Thiên (`tier 0 · cap 60`)** | `relay_town_gia_hung` | Cửa ngõ **Vô Môn Vô Phái** & Cổng **Tiểu Viện 3D** | **Trấn Khởi Đầu:** Tạo nhân vật, `6` Sư phụ **6 Lục Nghệ (`0..200`)**, Thương Hội sơ cấp, Hộ Tiêu PvE tập sự. |
| **2** | `town_lac_duong`<br>**Trung Châu Thành** | **Đợt 1** | **Tiên Thiên (`tier 1 · cap 120`)** *(đồng bộ `lacDuongZoneManifest.ts` về `tier 1`)* | `relay_town_lac_duong` | Sát **Tung Sơn · Thiếu Lâm Tự** (`Cương · Dương`) | **Thủ Phủ Kinh Tế & Rèn Đúc:** **Chợ Ký Gửi (Supabase)**, Đại Lò Rèn (**Công Tượng**), Tổng Tiêu Cục (**Hộ Tiêu PvE**), Nha Môn phát **Sát Thủ Lệnh PvE**. |
| **3** | `town_to_chau`<br>**Lâm An Thành** | Đợt 2 | **Tông Sư (`tier 2 · cap 200`)** | `relay_town_to_chau` | Nối **Đào Hoa Đảo** (`Âm · Nhu`) & **Cái Bang** (`Cương · Dương`) | **Thủ Phủ Mỹ Tửu, Y Dược & Cầm Kỳ:** Đại Tửu Lâu (**Tửu Nghệ**), Dược Phô (**Y Thuật**), Đình **Cầm Nghệ / Kỳ Nghệ**, Bến Đò Đông Hải & Phân Đà Cái Bang. |
| **4** | `town_tuong_duong`<br>**Tương Dương Thành** | Đợt 2 | **Tông Sư → Đại Tông Sư (`tier 2..3`)** | `relay_town_tuong_duong` | Sát **Núi Võ Đang** (`Nhu · Dương`) | **Trọng Trấn Chiến Sự & Tỷ Thí:** Đấu Đài Tỷ Thí (`1 HP` / `ghost_snapshots`), Khảo Nghiệm Phá Cảnh 3D, Đại Lò Công Tượng cao cấp, cổng **Tứ Tượng Đại Boss**. |
| **5** | `town_hac_thuy`<br>**Ô Nham Biên Trấn** | **Đợt 1** | **Đại Tông Sư (`tier 3 · cap 300`)** | `relay_town_hac_thuy` | Sát **Vạn Độc Quật · Ngũ Độc Giáo** (`Độc · Âm`) | **Biên Trấn Tự Do:** Không áp thuế `+20%` lên Ngũ Độc (`taxPunishExemptForEvilSect: true`), trạm **Độc Thuật**, điểm trả **Hộ Tiêu PvE Thất Bàn** lợi nhuận cao nhất. |

```mermaid
flowchart LR
    GV["0. Vân Tê Đảo (Quê nhà 1.B · Dưỡng Thành & 6 Lục Nghệ)"]
    GH["1. Thủy Vân Trấn (Hậu Thiên · 60)"]
    LD["2. Trung Châu Thành (Tiên Thiên · 120)"]
    TC["3. Lâm An Thành (Tông Sư · 200)"]
    TD["4. Tương Dương Thành (Tông Sư–Đại Tông Sư)"]
    HT["5. Ô Nham Biên Trấn (Đại Tông Sư · 300)"]

    TL["Thiếu Lâm (Cương · Dương)"]
    CB["Cái Bang (Cương · Dương)"]
    DH["Đào Hoa Đảo (Âm · Nhu)"]
    VD["Võ Đang (Nhu · Dương)"]
    ND["Ngũ Độc (Độc · Âm)"]

    GV <-->|"Bến Thuyền (homestead_entry ↔ Thạch Khê Thôn / Thủy Vân)"| GH
    GH -->|"Quan Đạo 1 (Hộ Tiêu PvE Sơ Cấp)"| LD
    GH -.->|"Đường thủy ven hồ"| TC
    LD <-->|"Quan Đạo 2 (Hộ Tiêu PvE Trung Cấp)"| TC
    LD <-->|"Quan Đạo 3 (Hộ Tiêu PvE Kinh Sở)"| TD
    TD <-->|"Quan Đạo 4 (Hộ Tiêu PvE Thất Bàn)"| HT

    LD --- TL
    TC --- CB
    TC --- DH
    TD --- VD
    HT --- ND
```

---

## 2. Bộ `8` Cụm Tương Tác Trong Thành Trấn

1. **Dịch Trạm WWM (`Relay Station`):** Mở Fast Travel sau khi tự đi bộ tới chạm cột mốc lần đầu (`unlockedRelayStationIds`), đặt kèm **Bia Lưu Bút (`world_signposts`)**.
2. **Chợ Ký Gửi (`10%` Thuế, `10–15` ô, `48h`, cọc cố định `2%` qua Supabase RPC) & Thương Hội NPC** (+20%..35% cho Solo tự cung tự cấp; Cống Hiến Môn Phái miễn phụ phí này).
3. **Khu Xưởng `6` Lục Nghệ (`Quỹ Hoạt Lực` — Ch. #14):** **Lò Rèn (Công Tượng)** · **Y Quán (Y Thuật)** · **Độc Phường (Độc Thuật)** · **Tửu Phường (Tửu Nghệ)** · **Thanh Âm Đình (Cầm Nghệ)** · **Kỳ Các (Kỳ Nghệ)**.
4. **Tiêu Cục & Nha Môn:** Nhận chuyến **Hộ Tiêu 100% PvE** (Quỹ `Hoạt Lực`) và nhận **Sát Thủ Lệnh PvE** (mở hộp thưởng qua Quỹ `Thể Lực`).
5. **Đấu Đài Tỷ Thí (`1 HP` floor & `ghost_snapshots`):** Thử chiêu với người chơi (`online_hub`) hoặc **Ảnh Thân AI** trong `solo`.
6. **Khảo Nghiệm Phá Cảnh (`BreakthroughTrial` 3D WS3D):** Dùng đầy đủ trang bị & tâm pháp (bỏ Độ Kiếp / Vô Trang Bị).
7. **Phân Đà Khất Cái & Sân Dưỡng Thành:** Nơi gặp NPC **Nhàn Du (`Quỹ Tinh Lực`)** và mạng lưới tình báo Cái Bang (`17F`).
8. **Cổng Tiểu Viện Gia Viên (`homestead_entry` → `tieu_vien_gia_vien`):** Vào nông trại, suối câu cá, mỏ khai khoáng, tửu phường & Đình Cầm Kỳ cá nhân (Ch. #20).

---

## 3. Danh Mục `10` Vùng Dã Ngoại (`Đợt 2` mở rộng đầy đủ trên nền `11` Zone Đợt 1) & `59` NPC

| Vùng Thành Trấn | `2` Vùng Dã Ngoại Đính Kèm (`zoneId`) | Bậc Cảnh & Trần | Sinh Thái Thu Thập (`Quỹ Hoạt Lực` — Nuôi Đủ `6` Lục Nghệ) | Tinh Anh / Boss (`Quỹ Thể Lực`, `0 eqRolls`) & Bí Cảnh |
|---|---|---|---|---|
| **Thủy Vân Trấn** | 1. `wild_gia_hung_truc_lam` (*Trúc Lâm Giang Nam*)<br>2. `wild_gia_hung_dong_khoang` (*Khe Đá Vô Danh*) | **Hậu Thiên** (`postnatal`, `cap 60`) | Tre trúc/Gỗ Ngô Đồng (**Cầm Nghệ**), thảo dược (**Y Thuật**), quặng đồng (**Công Tượng**), đá khắc (**Kỳ Nghệ**). | Quái & Tinh Anh Hậu Thiên + lối vào **Huyết Trì Luyện Cốt** & **Cổ Lò Rèn**. |
| **Trung Châu Thành** | 3. `wild_lac_duong_tung_cuoc` (*Chân Núi Tung Sơn*)<br>4. `wild_lac_duong_hoang_ha` (*Bãi Đá Hoàng Hà*) | **Tiên Thiên** (`innate`, `cap 120`) | Quặng Huyền Thiết hiếm, gỗ thông, giấy cổ/đá bia (**Kỳ Nghệ**), dược thảo đồi đá. | Tinh Anh/Boss Tiên Thiên + lối vào **Tàng Kinh Các** & **Võ Lâm Lôi Đài Tuần**. |
| **Lâm An Thành** | 5. `wild_to_chau_thai_ho` (*Ven Hồ Thái Hồ*)<br>6. `wild_to_chau_duoc_son` (*Đồi Dược Giang Nam*) | **Tông Sư** (`grandmaster`, `cap 200`) | Hái dược hiếm, mật hoa/ngũ cốc (**Tửu Nghệ**), gỗ quý/tơ tằm (**Cầm Nghệ**), giống cá. | Tinh Anh/Boss Tông Sư + lối vào **Linh Thảo Thâm Cốc** & **Tụ Bảo Sơn Trang**. |
| **Tương Dương Thành** | 7. `wild_tuong_duong_han_thuy` (*Bờ Sông Hán Thủy*)<br>8. `wild_tuong_duong_bach_ho_nhai` (*Vách Đá Hắc Sơn*) | **Tông Sư → Đại Tông Sư** (`200..300`) | Khoáng thạch cao cấp (**Công Tượng**), cổ mộc, kỳ thạch (**Kỳ Nghệ**), thảo dược trân phẩm. | Boss Vùng cao cấp + cổng **Bí Cảnh Co-op 3 người / Smart Assist AI (`Tứ Tượng Đại Boss`)**. |
| **Ô Nham Biên Trấn** | 9. `wild_hac_thuy_chuong_lam` (*Ô Lĩnh Độc Lâm*)<br>10. `wild_hac_thuy_co_mo` (*Thung Lũng Cổ Khoáng*) | **Đại Tông Sư** (`great_grandmaster`, `cap 300`) | Độc thảo quý (**Độc Thuật**), Tài Nguyên Hiếm & Đá **Bảo Thạch 5 Thiên Hướng** cao nhất. | Tinh Anh/Boss Đại Tông Sư + bãi Phôi & Bản Vẽ 12 Bộ bậc 4 + hạt giống trân phẩm. |

---

## 4. Quy Hoạch `4` Tuyến Quan Đạo Hộ Tiêu `100% PvE` (`Quỹ Hoạt Lực`)

| # | Tuyến Quan Đạo (`routeId`) | Đợt | Nối Thành Trấn | Thử Thách Hộ Tiêu PvE (Khóa Fast Travel & `traversePortal` · `0` PK người chơi) |
|---|---|---|---|---|
| **1** | `road_so_cap_giang_nam` | **Đợt 1** | `Thủy Vân ↔ Trung Châu` | Sơn Tặc AI sơ cấp (`postnatal`) — thưởng Ngân Lượng & vật tư Công Tượng. |
| **2** | `road_trung_cap_trung_nguyen` | Đợt 2 | `Trung Châu ↔ Lâm An` | Sơn Tặc AI Tiên Thiên (`innate`) kèm Hào Quang JX1 — thưởng Ngân Lượng & Bảo Thạch. |
| **3** | `road_kinh_so_chinh_dao` | Đợt 2 | `Trung Châu ↔ Tương Dương` | Đạo Tặc Tinh Nhuệ AI Tông Sư (`grandmaster`) — thưởng Ngân Lượng, Lệnh Bài & Bảo Thạch. |
| **4** | `road_hiem_dia_tay_nam` | **Đợt 1** | `Tương Dương/Trung Châu ↔ Ô Nham` | Ổ Phục Kích Biên Ải AI Đại Tông Sư (`great_grandmaster`) — lợi nhuận PvE cao nhất *(PvP Cướp Tiêu & `Sát Khí` ở trạng thái Dormant `1A`)*. |

---

## 5. Hợp Đồng Map Creation Studio (`tools/map-creation-studio/`), Audio & Ánh Xạ Scene Cổ Long

```typescript
export type WorldRegionCategory = 'town' | 'wilderness' | 'convoy_road' | 'sect_hub' | 'homestead';

export interface WorldZoneTopologyMetadata {
  readonly zoneId: string;
  readonly category: WorldRegionCategory;
  readonly rolloutWave: 1 | 2;                  // 1 = 11 Zone Live + Gia Vien/Pha Canh | 2 = +15 Zone mo rong
  readonly realmBand: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster';
  readonly relayStationId: string | null;       // Mo khoa bang di bo lan dau
  readonly isSafeZone: boolean;                 // true trong 5 Thanh Tran, noi vien Son Mon & Gia Vien
  readonly taxPunishExemptForEvilSect: boolean; // true tai O Nham Bien Tran (#5)
  readonly maxHubPresencePlayers: number;       // 40-50 cho online_hub Thanh Tran, 1 trong solo, <=3 Gia Vien
  readonly npcPlacementCount: number;           // Dong bo 59 NPC Nhan Du
  readonly ambientAudioKey: string;
  readonly defaultSurfaceTerrain: string;
  readonly connectedZoneIds: readonly string[];
}
```

- **Audio nền (`Dev-only` vs Thương mại):** `20` file WAV `vsk:` sẵn có (`Burning/Cooking01/Drink01/Lake01/Horse01/Bamboo01...`) chỉ dùng làm **`Dev-only` placeholder**; bản phát hành thương mại thay **`100%` bằng Google Flow Music** (`source: "google-flow:"`, Ch. #15 & #18).
- **Ánh xạ Scene Cổ Long (`WebGL Tile <= 2048px`, `46.0 × 28.52 px/m`):** `Scene10` (Làng & Tiểu Viện 3D), `Scene05/00/012/04/019` (5 Thành Trấn), `Scene102/105/103/031_03/037` (5 Sơn Môn), `Scene007/01/024/013` (4 Quan Đạo), `Scene031_01..Scene00_00_00` (10 Dã Ngoại) và các scene Bí Cảnh/Khảo Nghiệm Phá Cảnh WS3D (không dùng Phaser).
