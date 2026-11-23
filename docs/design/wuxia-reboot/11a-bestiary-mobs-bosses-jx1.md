# Phụ Lục 11A — Hệ Quái Dã Ngoại, Quái Xanh/Vàng, Boss Sát Thủ & Đại Boss Hoàng Kim Theo Khu Vực *(Kiểu Võ Lâm Truyền Kỳ)*

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — phân tầng quái JX1 `Trắng · Xanh · Thủ Lĩnh Vàng · Sát Thủ Tím · Đại Boss Hoàng Kim` trên `10` vùng Dã Ngoại, khóa `0 equipmentRolls` & `ClaimResourcePool 24h`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nội dung:**
  - Hạ tầng Thể Lực `24h`, Bí Cảnh 2.5D & Gỡ `equipmentRolls`: [Chương #11](./11-enemies-dungeons-drops-stamina.md)
  - Bản đồ `5` Thành Trấn, `10` Vùng Dã Ngoại & `4` Tuyến Quan Đạo: [Phụ Lục 02A](./02a-world-towns-routes-topology.md)
  - Công thức $K_{\text{zone}}$ hàm mũ `×10`, Giáp & `10` Phản Ứng Ngũ Hành: [Chương #10](./10-combat-pipeline-stats-elements.md)
  - Kinh tế `5` Nghề Ngũ Hành & Bảo Thạch tinh gọn: [Chương #12](./12-equipment-sets-gems-bag.md), [Chương #14](./14-professions-production-market.md)
  - Hạ tầng VPS Shard & Co-op 3 người: [Chương #16](./16-multiplayer-and-map-studio.md)
  - Bộ `5` Môn Phái Ngũ Hành & *Tình Báo Khất Cái*: [Chương #17](./17-martial-sects-kim-dung.md), [Phụ Lục 17F](./17f-sect-05-cai-bang.md)

---

## 1. Năm Tầng Quái Dã Ngoại Kiểu *Võ Lâm Truyền Kỳ (JX1)*

Toàn bộ hệ quái trên `10` vùng Dã Ngoại ([Phụ Lục 02A](./02a-world-towns-routes-topology.md)) vận hành trực tiếp trên vòng lặp 60Hz `WorldCombatRuntime.ts`, **KHÔNG bao giờ rơi trang bị hoàn chỉnh (`0 equipmentRolls`)** và phân định rạch ròi nguồn miễn phí Thể Lực vs nguồn dùng **`ClaimResourcePool` (`24h`)**:

| Tầng Quái (Màu Tên) | Mã Nội Bộ (`MobTierKind`) | Cơ Chế Xuất Hiện & Thực Chiến 2.5D | Thể Lực (`24h`) | Phần Thưởng & Vai Trò Kinh Tế *(0 trang bị hoàn chỉnh)* |
|---|---|---|---|---|
| **1. Quái Thường (`Trắng`)** | `normal` | Tụ thành bãi mật độ đều trên `10` vùng Dã Ngoại; **mỗi bãi mang `1–2` Hành Ngũ Hành cố định** để người chơi chọn bãi khắc hệ cày nhanh. | **`0` Thể Lực** | Nguồn cày chính **`combatExp` (Kinh Nghiệm Võ Học)**, nguyên liệu nền `5` Nghề và Ngân Lượng trong trần `DAILY_NORMAL_MONSTER_REWARD_CAP`. |
| **2. Quái Xanh (`Xanh Lam`)** | `elite_blue` | Sinh xen kẽ (`8–12%` hoặc chu kỳ `3–5 phút`) trong bãi thường; mang **`1` dòng Hào Quang JX1 ngẫu nhiên**. | **`0` Thể Lực** | **`3×` `combatExp`**, nguyên liệu phẩm chất tốt hơn và tỷ lệ rơi **Mảnh Bản Vẽ Bộ / Phôi rèn nền**. |
| **3. Thủ Lĩnh Vàng (`Vàng Kim`)** | `elite_gold` | **`1` Thủ Lĩnh cố định / vùng Dã Ngoại**, hồi sinh mỗi **`15–30 phút`** trên VPS Shard; mang **`2` dòng Hào Quang** + chiêu telegraph 2.5D. | **`ClaimResourcePool` (`1× / 2× / 3×`)** | Tạo `PendingBattleRewardOffer` (`72h`): **Phôi rèn hiếm, Bản Vẽ Bộ, Đá Khảm Bảo Thạch, Ngân Lượng** *(có thể bỏ qua không mở nếu không muốn tiêu Thể Lực)*. |
| **4. Boss Sát Thủ (`Tím`)** | `assassin_boss` | Triệu hồi qua **Sát Thủ Lệnh** nhận tại Nha Môn / Phân Đà theo Đại Cảnh (kiểu *Nhiếp Thí Trần* JX1), lần theo tọa độ hạ mục tiêu ẩn nấp. | **`ClaimResourcePool` (`1× / 2× / 3×`)** | **Hộp Sát Thủ:** **Đá Khảm Bảo Thạch, Đá Trợ Rèn (`ArtisanSystem`)** & Nguyên liệu **Đúc Thần Binh**. |
| **5. Đại Boss Hoàng Kim Dã Ngoại (`Đỏ Vàng`)** | `golden_world_boss` | **`5` Đại Boss đại diện `5` Hành Ngũ Hành** xuất hiện trên vùng Dã Ngoại cố định theo **khung giờ server VPS**. | **`ClaimResourcePool` (`1× / 2× / 3×`)** | **Bản Vẽ Bộ bậc cao, Phôi Thần Binh hiếm, Bảo Thạch Tuyệt Phẩm, Lệnh Bài Ngoại Trang & Ngân Lượng** *(chia thưởng theo mốc đóng góp sát thương)*. |

*(Lưu ý: Song song với `5` Đại Boss Hoàng Kim Dã Ngoại, Bí Cảnh Co-op 3 người vẫn giữ **`Tứ Tượng Đại Boss` Tuần** ở Chương #11 với bảng tổng kết sát thương tuần riêng.)*

---

## 2. Hệ Thống `6` Hào Quang JX1 & Chiến Thuật Chọn Bãi Khắc Hệ Ngũ Hành

### 2.1. Sáu Dòng Hào Quang Cho Quái Xanh (`1` Dòng) & Thủ Lĩnh Vàng (`2` Dòng)
Toàn bộ Hào Quang chạy theo **giây (`clock: 'seconds'`)** trong `WorldCombatRuntime.ts` (không dùng số lượt cũ):

| ID Hào Quang (`Jx1AuraAffixId`) | Tên Hiển Thị | Tác Dụng Trong Giao Tranh 2.5D | Gợi Ý Khắc Chế / Đối Phó |
|---|---|---|---|
| `phan_chan` | **Phản Chấn** | Phản lại một phần sát thương cận chiến theo chu kỳ; xung quanh thân có vòng gai ánh sáng cảnh báo. | Giữ nhịp đánh tầm trung/xa hoặc chừa **Thân Pháp / Bá Thể** né nhịp dồn. |
| `tat_phong` | **Tật Phong** | Tăng **`+25%`** Tốc Độ Di Chuyển & Tốc Độ Ra Đòn, thu ngắn thời gian telegraph đòn quét. | Dùng chiêu Làm Chậm (*Ngô Công Cổ*, *Vòng Kim Cang*, *Tử Môn*) để ghim chân. |
| `thiet_huyet` | **Thiết Huyết** | Tăng **`+60%` MaxHP** & cộng thêm Giáp Ngoại Gia/Kháng theo bậc khu vực. | Dùng Xuyên Giáp (*Hàng Long*, *Nhiên Mộc*, *Đạn Chỉ*) hoặc DoT Ngũ Độc. |
| `doc_vu` | **Độc Vụ** | Tỏa vệt sương độc nhẹ quanh chân gây DoT Hành Mộc theo giây (`CombatSystem.applyDotDamage`). | Dẫn quái ra khỏi vệt độc, ưu tiên đánh di chuyển liên tục (*Kiting*). |
| `ho_khang` | **Hộ Kháng** | Tăng mạnh Kháng một Hành Ngũ Hành cố định & tạo lớp Hộ Thể tái tạo mỗi `12s`. | Chuyển Hộp Võ Công khác Hành hoặc dùng **Nghịch Chuyển Ngũ Hành** (Đào Hoa). |
| `cuong_bao` | **Cuồng Bạo** | Tăng sát thương & Bạo Kích mạnh khi HP tụt xuống dưới `40%`. | Giữ sẵn chiêu Khống Chế / *Tá Lực Đả Lực* hoặc Ngộ Kỹ để dứt điểm pha cuối. |

### 2.2. Chọn Bãi Khắc Hệ Chuẩn *Võ Lâm Truyền Kỳ*
Nhờ giữ cơ chế **Ngũ Hành tương khắc** (`Kim → Mộc → Thổ → Thủy → Hỏa → Kim`), người chơi các phái lựa chọn bãi Dã Ngoại đúng sở trường để tối ưu tốc độ cày `combatExp` và nguyên liệu (tương tự chọn bãi *Kim/Mộc/Thổ* trong JX1):
- **Thiếu Lâm (`Kim`):** Luyện cực nhanh tại bãi **Mộc** (*Trúc Lâm Giang Nam*, *Rừng Chướng Biên Ải*).
- **Ngũ Độc (`Mộc`):** Càn quét mượt bãi **Thổ** (*Khe Đá Vô Danh*, *Bờ Sông Hán Thủy*).
- **Võ Đang (`Thổ`):** Đứng trụ cực khỏe tại bãi **Thủy** (*Bãi Đá Hoàng Hà*, *Ven Hồ Thái Hồ*).
- **Đào Hoa Đảo (`Thủy`):** Dọn gọn bãi **Hỏa** (*Đồi Dược Giang Nam*, *Vách Đá Hắc Sơn*) — hoặc tự *Nghịch Chuyển* khi cần.
- **Cái Bang (`Hỏa`):** Phá Giáp siêu tốc tại bãi **Kim** (*Chân Núi Tung Sơn*, *Thung Lũng Cổ Khoáng*).

---

## 3. Bản Đồ Phân Bố Quái, Thủ Lĩnh Vàng & `5` Đại Boss Hoàng Kim Trên `10` Vùng Dã Ngoại

Đồng bộ 100% với `10` vùng Dã Ngoại trong [Phụ Lục 02A](./02a-world-towns-routes-topology.md), `zoneTierIndex` quyết định động **$K_{\text{zone}}$ hàm mũ `×10`** (Chương #10) và cấp độ `hostRealmId` đúng thực tế (sửa bug `WorldEncounterAdapter.ts:183`):

| Thành Trấn | Vùng Dã Ngoại (`zoneId` · `tier` · $K_{\text{zone}}$) | Hệ Bãi Quái | Quái Thường (`Trắng`) & Xanh | Thủ Lĩnh Vàng (`15–30 phút`) | Đại Boss Hoàng Kim Dã Ngoại (`5` Hành · Giờ Server) |
|---|---|---|---|---|---|
| **Gia Hưng Trấn** | 1. `wild_gia_hung_truc_lam` (*Trúc Lâm Giang Nam* · `tier 0 · ×1`)<br>2. `wild_gia_hung_dong_khoang` (*Khe Đá Vô Danh* · `tier 0 · ×1`) | **Mộc / Thủy**<br>**Thổ / Kim** | Bạch Viên, Lang Độc, Sơn Tặc<br>Hôi Hùng Đá, Thiết Giáp Tặc | **Hắc Phong Trại Chủ**<br>**Thiết Thạch Đạo Tặc** | *(Khu tân thủ Hậu Thiên — bảo vệ người mới, không thả Đại Boss Hoàng Kim)* |
| **Lạc Dương Thành** | 3. `wild_lac_duong_tung_cuoc` (*Chân Núi Tung Sơn* · `tier 1 · ×10`)<br>4. `wild_lac_duong_hoang_ha` (*Bãi Đá Hoàng Hà* · `tier 1 · ×10`) | **Kim / Thổ**<br>**Thủy / Kim** | Phản Tăng, Đồng Nhân Lạc, Hắc Đao<br>Thủy Tặc Hoàng Hà, Thiết Tưởng Tặc | **Hỏa Công Phản Đồ**<br>**Sa Thông Thủy Quái** | **Kim Cang Đại Sư (`Hệ Kim`)** — *Chân Núi Tung Sơn* *(Sóng Chuông + Phản Chấn — sợ Cái Bang Hỏa)* |
| **Tô Châu Thành** | 5. `wild_to_chau_thai_ho` (*Ven Hồ Thái Hồ* · `tier 2 · ×100`)<br>6. `wild_to_chau_duoc_son` (*Đồi Dược Giang Nam* · `tier 2 · ×100`) | **Thủy / Mộc**<br>**Hỏa / Mộc** | Thủy Khấu Thái Hồ, Ám Ảnh Tà Khách<br>Độc Xà Dược Sơn, Hỏa Tặc Đốt Rừng | **Bích Ba Quỷ Thủ**<br>**Xích Diễm Dược Ma** | **Đông Hải Âm Ma (`Hệ Thủy`)** — *Ven Hồ Thái Hồ* *(Đốt Nội Lực + Ảo Ảnh — sợ Võ Đang Thổ)*<br>**Liệt Hỏa Bang Chủ (`Hệ Hỏa`)** — *Đồi Dược* *(Hỏa Địa xuyên Giáp — sợ Đào Hoa Thủy)* |
| **Tương Dương Thành** | 7. `wild_tuong_duong_han_thuy` (*Bờ Sông Hán Thủy* · `tier 2..3`)<br>8. `wild_tuong_duong_bach_ho_nhai` (*Vách Đá Hắc Sơn* · `tier 3 · ×1,000`) | **Thổ / Hỏa**<br>**Kim / Hỏa** | Thiết Kỵ Tàn Quân, Trọng Giáp Thương<br>Huyền Thiết Kiếm Nô, Hắc Giáp Sát Thủ | **Trấn Hà Thiết Tướng**<br>**Đoạn Nhai Kiếm Ma** | **Huyền Vũ Thổ Vương (`Hệ Thổ`)** — *Bờ Sông Hán Thủy* *(Thổ Giáp dày + Hồi Máu — sợ Ngũ Độc Mộc)*<br>*(Vách Đá Hắc Sơn đặt cổng **Tứ Tượng Đại Boss Tuần**)* |
| **Hắc Thủy Biên Trấn** | 9. `wild_hac_thuy_chuong_lam` (*Rừng Chướng Biên Ải* · `tier 3 · ×1,000`)<br>10. `wild_hac_thuy_co_mo` (*Thung Lũng Cổ Khoáng* · `tier 3 · ×1,000`) | **Mộc / Thủy**<br>**Kim / Thổ** | Kim Xà Lớn, Độc Thiềm, Cổ Sư Hắc Ám<br>Khôi Lỗi Huyền Thiết, Ác Tăng Hắc Thị | **Vạn Cổ Độc Tôn**<br>**Huyền Thiết Cự Khôi** | **Vạn Cổ Độc Hậu (`Hệ Mộc`)** — *Rừng Chướng Biên Ải* *(5 Cổ + Cắt Hồi Máu — sợ Thiếu Lâm Kim)* |

---

## 4. Cơ Chế `Sát Thủ Lệnh` & Chia Thưởng Đóng Góp Đại Boss Hoàng Kim Trên VPS

### 4.1. Vòng Lặp `Sát Thủ Lệnh` (`Tím` — Chuẩn *Nhiếp Thí Trần* JX1)
1. Người chơi đến **Nha Môn** (`3` Đại Thành Chính Đạo) hoặc **Ngũ Tiên Tổng Đàn / Phân Đà** nhận **Sát Thủ Lệnh** tương ứng Đại Cảnh giới hiện tại (`utcDayBucket`, giới hạn lượt lệnh sạch theo ngày).
2. Hệ thống cấp tọa độ dẫn tới một điểm ẩn trong `10` vùng Dã Ngoại (dẫn đường bằng **Thanh Phong Dẫn Lộ**).
3. Triệu hồi & hạ gục **Boss Sát Thủ (`Tím`)** trong trận 2.5D → sinh `PendingBattleRewardOffer` để người chơi chọn mở **Hộp Sát Thủ (`1× / 2× / 3×`)** bằng **Thể Lực (`ClaimResourcePool`)** — chuyên cung cấp **Bảo Thạch Khảm / Đá Trợ Rèn / Nguyên liệu Thần Binh**.

### 4.2. Luật `Đại Boss Hoàng Kim` Trên Dedicated VPS Shard (`Chống 1-Hit Cướp Trắng`)
1. **Thông báo & Tình Báo Độc Quyền:** Server phát thông báo trước **`5 phút`** khi sắp mở khung giờ Đại Boss Hoàng Kim; riêng đệ tử **Cái Bang `7–9` Túi** nhận **Tình Báo Khất Cái** biết chính xác điểm xuất hiện **trước `60 giây`** ([Phụ Lục 17F](./17f-sect-05-cai-bang.md)).
2. **Định danh & Chia Thưởng Theo Đóng Góp (`Contribution Eligibility`):**
   - Authoritative VPS Server ghi nhận điểm đóng góp thực chiến 2.5D (`sát thương gây ra`, `sát thương hứng chịu cho đồng đội`, `khống chế / giải trừ`) cho từng cá nhân và Tổ đội Co-op.
   - Mọi người chơi/Tổ đội **đạt ngưỡng đóng góp tối thiểu** và có mặt khi Boss ngã xuống đều nhận quyền **`PendingBattleRewardOffer` riêng** (trả bằng **Thể Lực `ClaimResourcePool` `1×..3×`**), kèm thưởng thêm cho Top đóng góp — tuyệt đối chấm dứt tình trạng chờ Boss còn 1% máu chạy tới "last-hit" cướp toàn bộ phần thưởng!

---

## 5. Hợp Đồng Dữ Liệu Code & Checklist Sửa Bug Trên `master`

### 5.1. Schema Cấu Hình Quái Theo Vùng (`src/data/drop/` & `src/core/world/`)
```typescript
export type MobTierKind =
  | 'normal'
  | 'elite_blue'
  | 'elite_gold'
  | 'assassin_boss'
  | 'golden_world_boss';

export type Jx1AuraAffixId =
  | 'phan_chan'
  | 'tat_phong'
  | 'thiet_huyet'
  | 'doc_vu'
  | 'ho_khang'
  | 'cuong_bao';

export type WuXingElementId = 'metal' | 'wood' | 'water' | 'fire' | 'earth';

export interface Jx1ZoneBestiarySpec {
  readonly zoneId: string;
  readonly zoneTierIndex: 0 | 1 | 2 | 3;         // Maps to hostRealmId + K_zone = 10^tier
  readonly packElements: readonly WuXingElementId[];
  readonly blueSpawnRate: number;                  // 0.08 .. 0.12
  readonly goldLeaderId: string;
  readonly goldRespawnSeconds: number;             // 900 .. 1800 (15-30m)
  readonly goldenWorldBossId: string | null;       // Null at Gia Hung novice zones
  readonly goldenWorldBossElement: WuXingElementId | null;
}
```

### 5.2. Checklist Bắt Buộc Khi Nối Code (`WorldEncounterAdapter.ts` · `WorldDropTables.ts`)
1. **Sửa ngay `WorldEncounterAdapter.ts:183`:** Thay `hostRealmId: 'mortal'` cứng thành `resolveRealmIdFromZoneTier(zone.zoneTierIndex)` để Tinh Anh/Thủ Lĩnh Vàng/Đại Boss ở Tiên Thiên, Tông Sư, Đại Tông Sư cấp đúng hòm thưởng theo cảnh giới.
2. **Xóa sạch `equipmentRolls`:** Kiểm tra lại `WorldDropTables.ts`, `WorldBossMechanic.ts`, `Dungeons.ts` và `SectTrialSchedule.ts` — bảo đảm `5/5` tầng quái trên chỉ rơi `combatExp`, tiền tệ trong trần, nguyên liệu 5 Nghề, Phôi rèn, Bản Vẽ Bộ, Đá Bảo Thạch và Lệnh Bài Ngoại Trang.
3. **Đồng bộ `PendingBattleRewardOffer`:** Tầng `elite_gold`, `assassin_boss` và `golden_world_boss` đi qua đúng một chủ sở hữu **`ClaimResourcePool.ts` (`24h`, hạn hòm chờ `CLAIM_OFFER_TTL_MS = 72h`, mức `1× / 2× / 3×`)**.
