# Phụ Lục 02A — Quy Hoạch Đại Thế Giới 2.5D: `5` Thành Trấn, `10` Dã Ngoại & `4` Tuyến Quan Đạo

- **Trạng thái:** ✅ Đã chốt — `v2.3 — Scene-Mapped & Code-Aligned` (`2026-11-22` — quy hoạch tổng thể Thành Trấn · Vùng Dã Ngoại theo `K_zone` · Tuyến Quan Đạo Áp Tiêu nối `5` Sơn Môn Ngũ Hành · khóa cứng Bảng Ánh Xạ `51` Scene Cổ Long)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`) · Asset Vault `6b238796` (`art-output/asset-vault-pilot-20261118/`) · Map Creation Studio R1 (`game/tools/map-creation-studio/`)
- **Liên kết kiến trúc & nội dung:**
  - Hạ tầng bản đồ 2.5D, VRAM, `walkableSurfaces`, Dịch Trạm WWM & mỏ `Shared`: [Chương #2](./02-world-portals-resources-map.md)
  - Công thức Rating động theo $K_{\text{zone}}$ hàm mũ `×10`: [Chương #10](./10-combat-pipeline-stats-elements.md)
  - Quái, Tinh Anh/Boss Vùng (`ClaimResourcePool 24h`, `0` `equipmentRolls`, sửa `hostRealmId`) & Bí Cảnh 2.5D: [Chương #11](./11-enemies-dungeons-drops-stamina.md)
  - Kinh tế 5 Nghề Ngũ Hành & Chợ Ký Gửi `10%`: [Chương #14](./14-professions-production-market.md)
  - `20` file Audio `6b238796` & Nhiệm vụ: [Chương #15](./15-quests-gacha-achievements-audio.md)
  - Shard VPS (`40–50` Thành / `15–20` Dã ngoại), PvP Cướp Tiêu & Map Studio R2/R3: [Chương #16](./16-multiplayer-and-map-studio.md)
  - Bộ `5` Môn Phái Ngũ Hành Kim Dung: [Chương #17](./17-martial-sects-kim-dung.md) ([17B Thiếu Lâm](./17b-sect-01-thieu-lam.md) · [17C Võ Đang](./17c-sect-02-vo-dang.md) · [17D Ngũ Độc](./17d-sect-03-ngu-doc.md) · [17E Đào Hoa Đảo](./17e-sect-04-dao-hoa-dao.md) · [17F Cái Bang](./17f-sect-05-cai-bang.md))

---

## 1. Quy Hoạch `5` Thành Trấn Đợt 1 (`40–50` Người / Shard) & Sơ Đồ Đại Thế Giới

Thay thế toàn bộ 26 bản đồ Tu Tiên cũ trên `master`, Đại Thế Giới Cao Võ 2.5D Đợt 1 tập trung vào **`5` Thành Trấn** nối chặt `4` Đại Cảnh Giới (**Hậu Thiên → Tiên Thiên → Tông Sư → Đại Tông Sư**) và **`5` Sơn Môn Ngũ Hành** — giữ mật độ người chơi đông đúc (`40–50` người/Shard ở thành, Chương #16) và tối ưu chi phí dựng Map Studio từ kho asset `6b238796`:

| # | ID & Tên Thành Trấn | Miền & Bậc Cảnh Giới (`zoneTierIndex` · $K_{\text{zone}}$) | Dịch Trạm WWM (`unlockedRelayStationIds`) | Sơn Môn Ngũ Hành Kết Nối | Vai Trò & Đặc Sản Độc Quyền *(Không lặp khuôn)* |
|---|---|---|---|---|---|
| **1** | `town_gia_hung`<br>**Gia Hưng Trấn** | Giang Nam Ven Đô<br>**Hậu Thiên (`tier 0 · ×1`)** | `relay_town_gia_hung` | Cửa ngõ **`Vô Môn Vô Phái`** *(thay Vô Danh Thôn cũ)* | **Trấn Khởi Đầu bình yên:** Điểm tạo nhân vật, `5` Sư phụ nhập môn `5` Nghề, Thương Hội sơ cấp và tuyến Tiêu tập sự an toàn (`0` PvP). |
| **2** | `town_lac_duong`<br>**Lạc Dương Thành** | Trung Nguyên<br>**Tiên Thiên (`tier 1 · ×10`)** | `relay_town_lac_duong` | Sát **Tung Sơn · Thiếu Lâm Tự** (`Hành Kim`) | **Thủ Phủ Kinh Tế & Pháp Luật:** Trung tâm **Chợ Ký Gửi**, Đại Lò Rèn (**Kim**), Tổng Tiêu Cục Trung Nguyên, **Nha Môn Sổ Truy Nã & Thiên Lao** (nơi thi hành *Phạt Mức A*), Bảng Xếp Hạng Boss Tuần. |
| **3** | `town_to_chau`<br>**Tô Châu Thành** | Giang Nam<br>**Tông Sư (`tier 2 · ×100`)** | `relay_town_to_chau` | Nối **Quy Vân Trang → Đào Hoa Đảo** (`Hành Thủy`) & **Hạnh Tử Lâm / Cái Bang** (`Hành Hỏa`) | **Thủ Phủ Mỹ Tửu, Y Dược & Đường Thủy:** Đại Tửu Lâu (**Hỏa**), Dược Phô lớn (**Thủy**), Bến Đò Đông Hải, tụ điểm Tịnh Y Cái Bang, đầu mối tuyến Tiêu Trung Cấp. |
| **4** | `town_tuong_duong`<br>**Tương Dương Thành** | Kinh Sở<br>**Tông Sư → Đại Tông Sư (`tier 2..3`)** | `relay_town_tuong_duong` | Sát **Núi Võ Đang** (`Hành Thổ`) & cửa ngõ Tây Nam | **Trọng Trấn Chiến Sự & Thần Binh:** Lôi Đài Phá Cảnh / Tỷ Thí lớn, Lò Đúc Thần Binh cao cấp, cổng Bí Cảnh **Tứ Tượng Đại Boss**, trạm xuất phát tuyến **Tiêu Hiểm Địa**. |
| **5** | `town_hac_thuy`<br>**Hắc Thủy Biên Trấn** | Biên Ải Tây Nam<br>**Đại Tông Sư (`tier 3 · ×1,000`)** | `relay_town_hac_thuy` | Sát **Vạn Độc Quật · Ngũ Độc Giáo** (`Hành Mộc · Tà`) | **Biên Trấn Tự Do Không Kỳ Thị Tà Phái:** Trung tâm Hắc–Bạch **không áp thuế phạt `+20%` Thương Hội lên Tà Phái**; điểm trả hàng **Tiêu Hiểm Địa** lợi nhuận cao nhất server, kề bãi Tài Nguyên Hiếm Đại Tông Sư. *(Đặt tên tách biệt để không trùng Đoàn Thị Đại Lý khi mở rộng về sau.)* |

```mermaid
flowchart LR
    GH["1. Gia Hưng Trấn (Hậu Thiên · K×1)"]
    LD["2. Lạc Dương Thành (Tiên Thiên · K×10)"]
    TC["3. Tô Châu Thành (Tông Sư · K×100)"]
    TD["4. Tương Dương Thành (Tông Sư–Đại Tông Sư)"]
    HT["5. Hắc Thủy Biên Trấn (Đại Tông Sư · K×1,000)"]

    TL["Thiếu Lâm Tự (Tung Sơn · Kim)"]
    CB["Cái Bang (Hạnh Tử Lâm · Hỏa)"]
    DH["Đào Hoa Đảo (Đông Hải · Thủy)"]
    VD["Võ Đang Phái (Tử Tiêu Cung · Thổ)"]
    ND["Ngũ Độc Giáo (Vạn Độc Quật · Mộc)"]

    GH -->|"Quan Đạo Sơ Cấp (An toàn · 0 PvP)"| LD
    GH -.->|"Đường thủy ven hồ"| TC
    LD <-->|"Quan Đạo Trung Cấp (PvP Cướp Tiêu vừa)"| TC
    LD <-->|"Quan Đạo Kinh Sở (Chính Đạo tuần tra)"| TD
    TD <-->|"Quan Đạo Hiểm Địa (PvP gắt · Lời nhất)"| HT

    LD --- TL
    TC --- CB
    TC --- DH
    TD --- VD
    HT --- ND
```

---

## 2. Bộ `7` Công Trình Trong Thành Trấn & Luật An Toàn / `Sát Khí`

### 2.1. `7` Cụm Công Trình Chuẩn *(Không Tái Lập `6` Nhà Động Phủ Cũ)*
Mọi Thành Trấn được dựng quanh `7` cụm tương tác rõ ràng (bỏ hoàn toàn `DongFuWheel` và các tòa nhà Đan Phòng / Tụ Linh Trận cá nhân ở Chương #4):

1. **Dịch Trạm WWM (`Relay Station`):** Chỉ mở Fast Travel sau khi người chơi tự đi bộ tới chạm cột mốc lần đầu và lưu vào `unlockedRelayStationIds` (Chương #2).
2. **Chợ Ký Gửi (`10%` Thuế, `10–15` ô, `48h`, cọc `2%`) & Thương Hội NPC:** Đặt tập trung ngay khu chợ thành thị.
3. **`4` Xưởng Nghề Trong Thành (`0` Thể Lực — Chương #14):** **Lò Rèn (Kim)** · **Y Quán (Thủy)** · **Tửu Quán (Hỏa)** · **Tiêu Cục (Thổ)** *(còn **Nông Điền / Rừng Mộc** đặt ở ngoại ô sát cổng thành để đúng không gian sinh thái)*.
4. **Nha Môn *(Sổ Truy Nã & Thiên Lao — Phạt Mức A)*:** Đặt tại `3` Đại Thành Chính Đạo (`Lạc Dương`, `Tô Châu`, `Tương Dương`) để phát lệnh & nhận thưởng Săn Truy Nã.
5. **Đấu Đài Tỷ Thí 1v1 *(Sàn `1 HP`)*:** Giao hữu thời gian thực an toàn theo `DuelSessionStateMachine.ts` (Chương #16).
6. **Cổng Lôi Đài Phá Cảnh (`Tribulation`):** Dẫn thẳng vào Lôi Đài 2.5D 3 pha khi đạt đủ `totalInsightGained` Tầng 12–18 (`savedOverworldAnchor`, Chương #7).
7. **Phân Đà Khất Cái *(Mạng Lưới Cái Bang)*:** Hiện diện tại **cả `5` Thành Trấn** để cung cấp **Tình Báo Khất Cái** (`30–60s` sớm trên Shard VPS) cho đệ tử Cái Bang và làm điểm kích hoạt phục kích khi có **`Huyết Sát Lệnh`** (Phụ lục `17F`).

### 2.2. Chính Sách An Toàn & Vệ Binh Theo `Sát Khí` (Chương #16 & `17D`)
- **`4` Thành Trấn Chính Đạo (`Gia Hưng, Lạc Dương, Tô Châu, Tương Dương`):**
  - **Khu an toàn tuyệt đối (Cấm PK).**
  - Kẻ mang **`Sát Khí > 0`** (tên Đỏ) bị **khóa Dịch Trạm thành trấn**, bị Vệ Binh cổng thành truy đuổi & khóa dịch vụ Nha Môn/Thương Hội; riêng **Ngũ Độc Giáo** mua đồ tại Thương Hội Thành Trấn Chính Đạo chịu thêm thuế `+20%` (Phụ lục `17D`).
- **`Hắc Thủy Biên Trấn (#5)`:**
  - Lõi trấn giữ an toàn giao thương để **cả phe Tà & Chính trả hàng Tiêu Hiểm Địa**, **không đánh thuế phạt `+20%` lên Tà Phái**; tuy nhiên **bước ra ngoài cổng trấn là vùng Hiểm Địa PvP Cướp Tiêu gắt nhất server**.

---

## 3. Danh Mục `10` Vùng Dã Ngoại (`15–20` Người / Shard), $K_{\text{zone}}$ & Cổng Bí Cảnh 2.5D

Mỗi vùng Dã Ngoại giữ trần **`15–20` người / Shard** (Chương #16), xuất ra metadata `zoneTierIndex` để `Armor.ts` & hệ Rating tính động **`K_zone` hàm mũ `×10`** (`×1 → ×10 → ×100 → ×1,000` ở Chương #10), đồng thời sửa dứt điểm lỗi `hostRealmId: 'mortal'` tại `WorldEncounterAdapter.ts:183` (Chương #11):

| Vùng Thành Trấn | `2` Vùng Dã Ngoại Đính Kèm (`zoneId`) | Bậc Cảnh & $K_{\text{zone}}$ | Sinh Thái Tài Nguyên `Shared` (`5` Nghề, `0` Thể Lực) | Tinh Anh / Boss Vùng (`ClaimResourcePool 24h`, `0 eqRolls`) & Cổng Bí Cảnh 2.5D |
|---|---|---|---|---|
| **Gia Hưng Trấn** | 1. `wild_gia_hung_truc_lam` (*Trúc Lâm Giang Nam*)<br>2. `wild_gia_hung_dong_khoang` (*Khe Đá Vô Danh*) | **Hậu Thiên**<br>`tier 0 · ×1` | Tre trúc, nông điền Mộc, quặng đồng Kim, suối thảo dược Thủy. | Quái thường & Tinh Anh/Boss Hậu Thiên + lối vào **Bí Cảnh Sơ Cấp (*Huyết Trì Luyện Cốt* / *Cổ Lò Rèn*)**. |
| **Lạc Dương Thành** | 3. `wild_lac_duong_tung_cuoc` (*Chân Núi Tung Sơn*)<br>4. `wild_lac_duong_hoang_ha` (*Bãi Đá Hoàng Hà*) | **Tiên Thiên**<br>`tier 1 · ×10` | Quặng Huyền Thiết Kim hiếm (`Shared` VPS tranh đoạt), rừng thông Mộc, dược thảo đồi đá. | Tinh Anh/Boss Tiên Thiên + lối vào **Tàng Kinh Các** (`ScriptureSteles.ts`) & **Võ Lâm Lôi Đài Tuần**. |
| **Tô Châu Thành** | 5. `wild_to_chau_thai_ho` (*Ven Hồ Thái Hồ*)<br>6. `wild_to_chau_duoc_son` (*Đồi Dược Giang Nam*) | **Tông Sư**<br>`tier 2 · ×100` | Hái dược hiếm Thủy, mật hoa/ngũ cốc Hỏa, gỗ quý Mộc (`Shared` VPS tranh đoạt). | Tinh Anh/Boss Tông Sư + lối vào **Dược Vương Cốc** (`HerbCauldron.ts`) & **Tụ Bảo Sơn Trang** (`TreasureVeins.ts`). |
| **Tương Dương Thành** | 7. `wild_tuong_duong_han_thuy` (*Bờ Sông Hán Thủy*)<br>8. `wild_tuong_duong_bach_ho_nhai` (*Vách Đá Hắc Sơn*) | **Tông Sư → Đại Tông Sư**<br>`tier 2..3` (`×100 / ×1,000`) | Khoáng thạch tôi Thần Binh (Kim), rễ cổ thụ ngàn năm (Mộc), thảo dược trân phẩm. | Boss Vùng cấp cao + cổng trực tiếp vào **Bí Cảnh Co-op 3 người & `Tứ Tượng Đại Boss`** (`BachHo, ChuTuoc, HuyenVu, ThanhLong`). |
| **Hắc Thủy Biên Trấn** | 9. `wild_hac_thuy_chuong_lam` (*Rừng Chướng Biên Ải*)<br>10. `wild_hac_thuy_co_mo` (*Thung Lũng Cổ Khoáng*) | **Đại Tông Sư**<br>`tier 3 · ×1,000` | Mật độ **Điểm Tài Nguyên Hiếm `Shared`** cao nhất server (`Kim · Mộc · Thủy`) — khóa tranh đoạt trên VPS Shard. | Tinh Anh/Boss Đại Tông Sư + bãi nguyên liệu Bảo Thạch / Phôi Bộ Bậc 4. |

*(Lưu ý bắt buộc theo Chương #11: Quái thường, Tinh Anh, Boss Vùng & Bí Cảnh đều **CHỈ rơi nguyên liệu / Phôi / Bản Vẽ Bộ / Đá Khảm Bảo Thạch / Ngân Lượng** — **tuyệt đối `0` `equipmentRolls`**.)*

---

## 4. Quy Hoạch `4` Tuyến Quan Đạo Áp Tiêu & Luật PvP Cướp Tiêu (Chương #14 & #16)

Chuyến **Áp Tiêu Manual** của **Tiêu Sư (Nghề Thổ)** buộc phải **đi bộ/cưỡi thú (`mount`) xuyên bản đồ qua các Tuyến Quan Đạo**, **khóa Dịch Trạm Fast Travel** trong suốt chuyến đi và được **Dedicated VPS WebSocket Server** phân xử:

| # | Tuyến Quan Đạo (`routeId`) | Nối Thành Trấn | Bậc & Nhịp Rủi Ro PvP | Luật Thực Chiến & Phần Thưởng / Hậu Quả |
|---|---|---|---|---|
| **1** | `road_so_cap_giang_nam`<br>**Quan Đạo Sơ Cấp** | `Gia Hưng Trấn ↔ Lạc Dương Thành` | **Hậu Thiên · `0` PvP** | **Chỉ có Sơn Tặc NPC phục kích** — tuyến tập sự để Tiêu Sư mới làm quen bảo vệ Tiêu Xa; không cho người chơi khác bật PK Cướp Tiêu. |
| **2** | `road_trung_cap_trung_nguyen`<br>**Quan Đạo Trung Cấp** | `Lạc Dương Thành ↔ Tô Châu Thành` | **Tiên Thiên – Tông Sư · PvP Cướp Tiêu vừa** | Mở **PK Cướp Tiêu (`3s` tụ khí báo hiệu)**; người cướp thành công lấy **`50–60%` lô tiêu**, dính **`+100` Sát Khí** (tên Đỏ, khóa Dịch Trạm, tụt `-10/10m` online ngoài an toàn). |
| **3** | `road_kinh_so_chinh_dao`<br>**Quan Đạo Kinh Sở** | `Lạc Dương Thành ↔ Tương Dương Thành` | **Tông Sư · Chính Đạo Tuần Tra Cao** | Giao lộ chính giữa 2 đại thành Chính Đạo — thu hút đệ tử Thiếu Lâm Tục Gia / Võ Đang / Cái Bang đi **Hộ Tiêu Co-op & Săn Truy Nã**. |
| **4** | `road_hiem_dia_tay_nam`<br>**Quan Đạo Hiểm Địa** | `Tương Dương Thành ↔ Hắc Thủy Biên Trấn` | **Đại Tông Sư · PvP Hiểm Địa Gắt Nhất** | Nằm sát biên ải Ngũ Độc: phần thưởng **Ngân Lượng, Bảo Thạch, Thiên Tài Địa Bảo & Đặc Sản Ngoại Vực** cao nhất server; kẻ bị Truy Nã thua trận chịu đủ **Truy Nã Phạt Mức A** (tịch thu `100%` tang vật + phạt Ngân Lượng cho Hiệp Khách + Thiên Lao / Trọng Thương debuff). |

---

## 5. Hợp Đồng Map Creation Studio R2/R3, Audio `6b238796` & Vòng Đời VRAM

### 5.1. Schema Export Mới Trên `CompiledMapRuntimeBundle` (`game/tools/map-creation-studio/`)
Toàn bộ `5` Thành Trấn, `10` Vùng Dã Ngoại, `4` Tuyến Quan Đạo và `5` Sơn Môn (`17B–17F`) dùng **`WorldPortalVisualStyle = 'pathway'` 100%** (xóa hoàn toàn cổng `'formation'` trong `WorldTypes.ts:187`), và xuất đúng schema mở rộng R2/R3:

```typescript
export type WorldRegionCategory = 'town' | 'wilderness' | 'convoy_road' | 'sect_hub';

export interface WorldZoneTopologyMetadata {
  readonly zoneId: string;
  readonly category: WorldRegionCategory;
  readonly zoneTierIndex: 0 | 1 | 2 | 3;      // K_zone multiplier: 1 | 10 | 100 | 1000
  readonly relayStationId: string | null;     // Bat buoc mo bang di bo lan dau (unlockedRelayStationIds)
  readonly isSafeZone: boolean;               // true trong 5 Thanh Tran & noi vien Son Mon
  readonly tazPunishExemptForEvilSect: boolean; // true tai Hac Thuy Bien Tran (#5)
  readonly shardMaxPlayers: number;           // 40-50 cho town, 15-20 cho wilderness/convoy_road
  readonly ambientAudioKey: string;           // Anh xa 12 file ambient/*.wav (6b238796)
  readonly defaultSurfaceTerrain: string;     // Anh xa 8 file footstep/*.wav (6b238796)
  readonly connectedZoneIds: readonly string[];
}
```

### 5.2. Ánh Xạ Bộ `20` File Audio Thực Tế (`art-output/asset-vault-pilot-20261118/vertical-slice-kit/audio/`)
Đồng bộ trực tiếp với kiểm kê tại [Chương #15](./15-quests-gacha-achievements-audio.md), Map Studio R2/R3 gán sẵn thẻ âm thanh cho từng lớp gạch nền và công trình:

| Nhóm Khu Vực / Bề Mặt | File Audio Sẵn Có (`6b238796`) | Gắn Kết Vận Hành 2.5D |
|---|---|---|
| **Lò Rèn · Tửu Quán · Y Quán · Tiêu Cục (Thành Trấn)** | `Burning.wav`, `Cooking01.wav`, `Drink01.wav`, `Lake01.wav`, `Horse01.wav` | Phát theo cự ly tương tác khu công trình Nghề Ngũ Hành trong `5` Thành Trấn (`muted = zero fetches`). |
| **Dã Ngoại · Rừng Trúc · Ven Hồ · Sơn Môn** | `Bamboo01.wav`, `dayForest.wav`, `Bird01.wav`, `wind01.wav`, `RainFallMedium.wav`, `ambient_Scene005.wav`, `ambient_Scene031.wav` | Gắn vào từng vùng Dã Ngoại, Sơn Môn Môn Phái & hiệu ứng Dẫn Lộ Phong Ảnh (`Guiding Wind`, Chương #3). |
| **Bước Chân Địa Hình (`footstep/*.wav`)** | `Road00.wav` *(Quan Đạo / Thành đá)*, `Grass_Audio00.wav` *(Cỏ)*, `Leaves00.wav` *(Rừng)*, `Snow00.wav` *(Tuyết)*, `IsWater00.wav` / `IsWater01.wav` *(Lội nước)*, `HObject00.wav` *(Sàn gỗ)*, `ST00.wav` *(Bậc đá Sơn Môn)* | Xuất thành lớp terrain tag trong `WorldZoneGroundManifest.ts` (bổ trợ bởi `WorldSceneAssetLifecycleManager` giải phóng hoàn toàn texture vùng cũ theo Chương #2). |

---

## 6. Bảng Ánh Xạ Scene Cổ Long Đã Chốt (`v2.3`) & Hợp Đồng Full-Scene Tile `<= 2048px`

### 6.1. Quy Tắc Full-Scene & WebGL Tile Contract
- **Quy tắc trọn vẹn 1 Scene (`100%` Kiến Trúc & Lối Đi):** Mọi bản đồ dựng từ Cổ Long (`43.39 px/m`, camera ORTHO `Elev 24° / rot_x=66°`) phải giữ trọn `100%` công trình kiến trúc, cầu, bậc thang, cổng thành và đường mòn chơi được của Scene gốc; chỉ cắt rìa đất hoang hoặc mặt biển trống ngoài rìa bản đồ.
- **WebGL-Safe Chunked Floor (`<= 2048×2048`):** Toàn bộ nền đất (`tiles/floor_r*_c*.png` qua `terrainTiles` trong `living-layers.json`), vòng lặp nước (`water/*.png`), ánh sáng đèn (`emissive_glow.png`), và từng lớp phủ Y-sort (`layers/*.png`) phải giữ mỗi texture `<= 2048×2048 px`. Mỗi Scene dùng duy nhất `1` bảng màu chung **Style A** (zero tile seam) và biên dịch collider thực qua Map Creation Studio (`bundle.json`).

### 6.2. Bảng Ánh Xạ Chính Thức (`World Zone -> Gu Long Scene`)

| Nhóm Khu Vực | Zone ID Game | Tên Hiển Thị | Scene Cổ Long Chốt | Quy Mô / Tile `<= 2048` | Ghi Chú Triển Khai |
|---|---|---|---|---|---|
| **Làng Khởi Đầu** | `zone_starter_courtyard` | Thanh Phong Thôn | **`Scene10` (`高立居`)** | ~`105×95m` (`~6` tiles) | Vùng trũng ven suối phẳng rợp trúc (thay vách núi dọc `Scene016`). |
| **Thành Trấn #1** | `town_gia_hung` | Gia Hưng Trấn | **`Scene05` (`揚瀾小鎮`)** | `7536×3920` (`8` tiles) | Full-scene thị trấn kênh đào Giang Nam (`tier 0 · ×1`). |
| **Thành Trấn #2** | `town_lac_duong` | Lạc Dương Thành | **`Scene00` (`洛陽`)** | `240×192m` (`21` tiles) | Đế đô Trung Nguyên (`tier 1 · ×10`; không dùng `Scene00_A`/`All`). |
| **Thành Trấn #3** | `town_to_chau` | Tô Châu Thành | **`Scene012` (`杭州`)** | ~`240×210m` (`~28` tiles) | Kinh thành kênh đào & bến đò Đông Hải (tỉa rìa biển trống, `tier 2 · ×100`). |
| **Thành Trấn #4** | `town_tuong_duong` | Tương Dương Thành | **`Scene04` (`城鎮街區`)** | ~`120×103m` (`~12` tiles) | Trọng trấn chiến sự & lò Thần Binh (`tier 2..3`). |
| **Thành Trấn #5** | `town_hac_thuy` | Hắc Thủy Biên Trấn | **`Scene019` (`金錢幫`)** | `158×136m` (`15` tiles) | Biên trấn tự do không thuế phạt `+20%` (`tier 3 · ×1,000`). |
| **Sơn Môn #1 (Kim)** | `sect_tung_son_thieu_lam` | Chùa Thiếu Lâm Tự | **`Scene102` (`少林寺`)** | `5280×3744` (`6` tiles) | Full-scene cổ tự núi Tung Sơn + `5` NPC Thiếu Lâm (`17B`). |
| **Sơn Môn #2 (Thổ)** | `sect_vo_dang` | Võ Đang Phái | **`Scene105` (`孔雀山莊`)** | ~`185×210m` (`~24` tiles) | Quần thể cung điện cao nguyên (gỡ tượng khổng tước xanh trên mái). |
| **Sơn Môn #3 (Mộc)** | `sect_ngu_doc` | Ngũ Độc Giáo | **`Scene103` (`唐門`)** | `182×140m` (`15` tiles) | Phủ đệ mái lục, hồ sen & mê cung tường đá. |
| **Sơn Môn #4 (Thủy)** | `sect_dao_hoa_dao` | Đào Hoa Đảo | **`Scene031_03` (`世外居`)** | ~`115×115m` (`~12` tiles) | Cao nguyên trúc đào biệt lập rìa biển Đông Hải. |
| **Sơn Môn #5 (Hỏa)** | `sect_cai_bang` | Cái Bang | **`Scene037` (`荒郊破廟`)** | `113×136m` (`12` tiles) | Cổ miếu lá thu & võ đài đá trung tâm (không dùng `Scene037_2`). |
| **Quan Đạo #1** | `road_so_cap_giang_nam` | Quan Đạo Sơ Cấp | **`Scene007` (`商道`)** | `9` tiles | Tuyến Gia Hưng ↔ Lạc Dương (`0` PvP, không dùng `Scene007 1`). |
| **Quan Đạo #2** | `road_trung_cap_trung_nguyen` | Quan Đạo Trung Cấp | **`Scene01` (`林道`)** | ~`18–20` tiles | Tuyến Lạc Dương ↔ Tô Châu (PvP Cướp Tiêu vừa). |
| **Quan Đạo #3** | `road_kinh_so_chinh_dao` | Quan Đạo Kinh Sở | **`Scene024` (`楓林瀑布`)** | ~`20–24` tiles | Tuyến Lạc Dương ↔ Tương Dương (rừng phong & suối thác). |
| **Quan Đạo #4** | `road_hiem_dia_tay_nam` | Quan Đạo Hiểm Địa | **`Scene013` (`峨嵋山道`)** | ~`20–24` tiles | Tuyến Tương Dương ↔ Hắc Thủy (PvP Hiểm Địa gắt nhất). |
| **Dã Ngoại `1..2`** | `wild_gia_hung_truc_lam` · `wild_gia_hung_dong_khoang` | Trúc Lâm Giang Nam · Khe Đá Vô Danh | **`Scene031_01`** · **`Scene014`** | ~`15–18` · `~12` tiles | Hậu Thiên `tier 0 · ×1` quanh Gia Hưng Trấn. |
| **Dã Ngoại `3..4`** | `wild_lac_duong_tung_cuoc` · `wild_lac_duong_hoang_ha` | Chân Núi Tung Sơn · Bãi Đá Hoàng Hà | **`Scene029`** · **`Scene03`** | ~`10–12` · `24` tiles | Tiên Thiên `tier 1 · ×10` quanh Lạc Dương. |
| **Dã Ngoại `5..6`** | `wild_to_chau_thai_ho` · `wild_to_chau_duoc_son` | Ven Hồ Thái Hồ · Đồi Dược Giang Nam | **`Scene008`** · **`Scene020`** | ~`12` · `~20–24` tiles | Tông Sư `tier 2 · ×100` (`Scene008` gỡ `3` ụ đất trắng chưa texture). |
| **Dã Ngoại `7..8`** | `wild_tuong_duong_han_thuy` · `wild_tuong_duong_bach_ho_nhai` | Bờ Sông Hán Thủy · Vách Đá Hắc Sơn | **`Scene030`** · **`Scene038`** | `15` · `~12` tiles | Tông Sư → Đại Tông Sư quanh Tương Dương. |
| **Dã Ngoại `9..10`** | `wild_hac_thuy_chuong_lam` · `wild_hac_thuy_co_mo` | Rừng Chướng Biên Ải · Thung Lũng Cổ Khoáng | **`Scene017`** · **`Scene00_00_00`** | `8` · `~20` tiles | Đại Tông Sư `tier 3 · ×1,000` quanh Hắc Thủy Biên Trấn. |
| **Lôi Đài & Bí Cảnh** | `arena_breakthrough_dais` + Bí Cảnh | Lôi Đài Phá Cảnh · Cổ Lò Rèn · Huyết Trì · Võ Đài · Dược Cốc · Tụ Bảo · Tứ Tượng · Tàng Kinh Các | **`arena_breakthrough_dais_v3`** (`0.62`, `1000×800`) · **`Scene033`** · **`Scene018`** · **`Scene107/106`** · **`Scene11`** · **`Scene006`** · **`Scene101`** · **`Scene102/scene102_01..02`** | `1` .. `18` tiles | Cộng `8` scene nội thất độc lập (`Scene800/802/028/801/00_00/00_in/05_00/11_00`) cho Quán Trọ, Thương Hội, Xưởng Nghề. |

