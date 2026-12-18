# Phụ Lục 17C — Đặc Tả Môn Phái #2: Võ Đang Phái (`Nhu · Dương · Thái Cực · 4` Tâm Pháp + `7` Bí Kíp) (`v3.4`)

> **Phiên bản:** `v3.4 — Full 33 Active Skills, [Space] Thân Pháp & 14 Realtime Heart Methods` | **Tham chiếu code:** `src/core/sect/modules/vo_dang/voDangModule.ts`, `src/core/combat/XinfaPassiveRuntimeV34.ts`, `src/data/xinfa/v34VoDangSkillSpecs.ts` | **Liên chương:** [05 — `14` Tâm Pháp + `27` Bí Kíp](./05-cultivation-realms-heart-methods.md), [08A — Chi Tiết 14 Tâm Pháp & 27 Bí Kíp](./08a-jianghu1-xinfa-skills-complete-port.md), [Quy Chuẩn `[Q]` Nội Tại](./weapon-parry-animations.md).

> **Danh Mục Tàng Kinh Các Võ Đang (`v3.4` — `11` Quyển = `4` Tâm Pháp + `7` Bí Kíp Võ Học):**
> - **4 Tâm Pháp Nội Công (`heart_method`, `VO_DANG_PURE_HEART_METHOD_IDS`):** `vo_dang_noi_dan_tam_phap` (*Võ Đang Nội Đan Tâm Pháp*, T2 Nhu), `vo_dang_cuu_duong_cong` (*Võ Đang Cửu Dương Công*, T3 Dương), `vo_dang_thai_cuc_than_cong` (*Thái Cực Thần Công*, T4 Nhu — Thái Cực Súc Thế 1.5s/Q/Né tối đa 3 tầng `+18%/tầng` toàn mục tiêu không mất khi miss + Tĩnh Công Hư Thực `+15%` phản kích tự động qua pipeline ICD `1.5s`, bạo kích `>= 1.5×`, hồi `5% MP`), `vo_dang_thuan_duong_vo_cuc` (*Thuần Dương Vô Cực Công*, T5 Dương — `0` `EXCHANGE_PIANXIANG`, Tử Tiêu Tiễn Xạ `35%` lan, Hậu Kỳ Vô Cực phản `20%` + `cleanPerfectChuThienCount` scale tới `+18%` Tốc Đánh & `-20%` MP `[Auto]`).
> - **7 Bí Kíp Võ Học (`martial_skill`, `bk_vd_*`):** Kiếm (`bk_vd_than_mon_thap_tam_kiem` Võ → `bk_vd_chan_vo_that_tiet_kiem` Tuyệt → `bk_vd_thai_cuc_kiem` *Thái Cực Kiếm Pháp* Trấn **[có Phản Kích `[Q]` nội tại]**), Quyền (`bk_vd_mien_chuong` Võ → `bk_vd_bat_quai_du_than_chuong` Tuyệt → `bk_vd_thai_cuc_quyen` *Thái Cực Quyền* Trấn **[có Phản Kích `[Q]` nội tại]**), Thân Pháp (`bk_vd_the_van_tung` *Thê Vân Tung*).

---

## 1. Hợp Đồng `identity` — Sơn Môn & NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v3.4`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'vo_dang'` | Đăng ký duy nhất qua `MartialSectRegistry`; `0` nhánh cứng `if (sectId === 'vo_dang')`. |
| **`sectNatures`** | **`['rou', 'yang']` (`Nhu · Dương`)** | Bản sắc Nội Gia: lấy tĩnh chế động (**Nhu**, khắc **`Nhu > Cương`**) & dưỡng sinh hậu kỳ (**Thuần Dương**, khắc **`Dương > Âm`**); **`0` `EXCHANGE_PIANXIANG` trên Tâm Pháp**. |
| **Tên hiển thị** | **Võ Đang Phái** | Chính đạo Nội Gia Tĩnh Công & Hiệp Tâm. |
| **Sơn môn WS3D** | **Núi Võ Đang — Tử Tiêu Cung (`Scene105`)** | `relay_vo_dang_tu_tieu` (khóa khi mang án `Phản Đồ`, hoặc `dormantSatKhi > 0` ở Phase PvP `1A`). |

### 1.1. Phân Khu Sơn Môn & NPC Nòng Cốt
1. **Nam Nham Sơn Môn & Đạo Quán Tiếp Khách** *(An toàn)* — Khảo nghiệm lập tâm hành hiệp.
2. **Tử Tiêu Cung & Thái Cực Quảng Trường** *(An toàn)* — **Tống Viễn Kiều / Xung Hư Đạo Trưởng**, tỷ thí `1 HP` / `ghost_snapshots`, Sổ Hiệp Nghĩa của **Trương Tùng Khê**.
3. **Kim Đỉnh Bế Quan Đường** *(An toàn)* — **Thái Sư Phụ Trương Tam Phong** truyền thụ *Thuần Dương Vô Cực*.
4. **Chân Võ Kiếm Đài** *(Đấu trường `0` Thể Lực & `0` Hoạt Lực)* — **Du Liên Châu** & **Ân Lê Đình** chủ khảo nhập môn và lập **`Chân Võ Thất Tiệt Trận`** (`60s` rời phái hợp pháp).
5. **Dược Lư Đan Phòng & Trà Đình** *(An toàn)* — Giao lưu **Y Thuật & Tửu Nghệ** (`6 Lục Nghệ 0..200`; Võ Đang không cấm rượu/thịt).

---

## 2. Hợp Đồng `entryTrial` — Không Chia Phe Nội/Ngoại Viện (`Lập Tâm Hành Hiệp`)

- **Tinh thần *Võ Đang Thất Hiệp*:** KHÔNG chia nhánh Xuất Gia / Tục Gia, KHÔNG cấm Mỹ Tửu hay sản phẩm **Tửu Nghệ** & **Tiểu Viện Gia Viên 3D** (Ch. #14 & #20).
- **Điều kiện & Khảo nghiệm (`0` Thể Lực & `0` Hoạt Lực):**
  1. `martialSectId === null` *(không mang án Phản Đồ Võ Đang)*.
  2. **Giải Vây Chân Núi:** Trợ dân / tiếp ứng tiêu xa **Hộ Tiêu PvE** quanh Nam Nham.
  3. **Trụ Thế `45 Giây` trước Du Liên Châu:** Né & đón đòn bằng di chuyển, `[3]` Thân Pháp hoặc `[Q]` Phản Kích nội tại.
  4. **Lập Thệ Thất Hiệp:** Mở khóa miễn phí Tâm Pháp nhập môn **`Võ Đang Nội Đan Tâm Pháp` (`vo_dang_noi_dan_tam_phap`)** và mở quyền đổi **`3` Tâm Pháp Nội Công + `7` Bí Kíp Võ Học** tại Tàng Kinh Các Võ Đang bằng Cống Hiến Sơn Môn.

---

## 3. Hợp Đồng `signatureMechanic` — `Thái Cực Điều Hòa`, `[Q]` Nội Tại *Thái Cực* & `Độ Thuần Hậu Kỳ` (`v3.4`)

1. **Thanh `Thái Cực Điều Hòa` (`buildVoDangCombatGauge` trong `voDangModule.ts`):**
   - Dựa trên **`cleanPerfectChuThienCount`** (`0..90`) và **`hiepNghiaTam`**: khi giữ đạo tâm trong sạch (`!taoHeartShattered && satKhi === 0`), cung cấp `-3%..16%` sát thương nhận (`highHarmony` khi `cleanPerfectChuThienCount >= 1` hoặc `hiepNghiaTam >= 20`).
   - Khi phá giới / Phản Phái (`taoHeartShattered`): đặt `cleanPerfectChuThienCount = 0`, giảm `healingEffectivenessMultiplier` về `0.88` và `-10%` ST Bạo.
2. **`[Q]` Nội Tại Duy Nhất Trên *Thái Cực Kiếm Pháp* / *Thái Cực Quyền* & Nội Tại *Thái Cực Thần Công* (`v3.4`):**
   - Trong hệ thống **2 Ô `[1] Auto + [3] Thân Pháp`** (`0` ô `[2] W` / `[4] R`), **`[Q]` Phản Kích nội tại** tự động mở khóa **DUY NHẤT** khi `[1] Auto` trang bị **`Thái Cực Kiếm Pháp` (`vo_dang_thai_cuc_kiem`)** hoặc **`Thái Cực Quyền` (`vo_dang_thai_cuc_quyen`)** (`0s` CD, tiêu Thể Lực chiến đấu + MP nội tại; đòn Đỏ không thể đỡ).
   - Phối hợp trực tiếp với 2 Thiên Phú của **`Thái Cực Thần Công` (`vo_dang_thai_cuc_than_cong`)**: **`Thái Cực Súc Thế`** (mỗi `1.5s` trong trận không đánh cộng `+1` tầng, `[Q]` hoặc Né nạp ngay `3` tầng; đòn `[Auto]` trúng kế tiếp `+18%/tầng` trên toàn bộ mục tiêu của lần đánh đó, đánh hụt không tiêu tầng; đòn phản `[Q]` không tiêu tầng Súc Thế) và **`Tĩnh Công Hư Thực`** (`+15%` Phản Kích tự động ICD `1.5s` qua `WuxiaDamagePipeline`, mọi Phản Kích & `[Q]` chắc chắn Bạo Kích `>= 1.5×` + hồi `5% MaxMP`).
3. **Độ Thuần `Thuần Dương Vô Cực` (`offlineSettlementHook` — Tích Trên `VO_DANG_PURE_HEART_METHOD_IDS` Ở Ô Chủ):**
   - Chỉ cộng **`+chuThienPerfectGained`** vào `cleanPerfectChuThienCount` khi đang lắp một trong `4` Tâm Pháp Võ Đang (`VO_DANG_PURE_HEART_METHOD_IDS`) tại **Ô Chủ (`mainScrollId`)** — trực tiếp nuôi nội tại **`Hậu Kỳ Vô Cực` (`MainOnly`)** trên *Thuần Dương Vô Cực Công* scale tới `+18%` Tốc Đánh & `-20%` MP `[Auto]` (`0` `EXCHANGE_PIANXIANG`).
   - **Trần theo Canonical Realm (`VO_DANG_PURITY_CAP_BY_REALM`):** `postnatal: 3`, `innate: 10`, `grandmaster: 30`, `great_grandmaster: 90` *(dormant: `martial_sovereign: 120`, `martial_monarch: 150`)*. *(Điều kiện vỡ Độ Thuần khi `dormantSatKhi > 0` giữ ở trạng thái Dormant `1A` sẵn sàng cho Phase PvP sau.)*

---

## 4. Hợp Đồng `Tàng Kinh Các Võ Đang` — `4` Tâm Pháp Nội Công + `7` Bí Kíp Võ Học (`v3.4`)

> **Luật `v3.4` (`0` Sect-Lock · `0` `EXCHANGE_PIANXIANG` · `0` `Shared Passive Pool` rời · 2 Ô `[1] Auto + [3] Thân Pháp`):** Mọi quyển đã đổi và học trong Tàng Kinh Các **không bao giờ bị khóa hay xóa khi rời/phản phái**; chỉ `Tán Công` (`80%` hoàn `Tâm Đắc + Võ Học`) mới quên quyển.

### 4.1. `4` Tâm Pháp Nội Công (`manualCategory: 'heart_method'` — Lắp `1 Chủ + 1..3 Phụ`, `0` Chiêu Chủ Động)

| `scrollId` | Tên Tiếng Việt | Bậc · Hệ | Yêu Cầu Đổi | Thiên Phú Tự Kích `100%` (`XinfaPassiveRuntimeV34.ts`) |
|---|---|---|---|---|
| `vo_dang_noi_dan_tam_phap` | **Võ Đang Nội Đan Tâm Pháp** | `T2` Nhu | Bậc `0` · `0` CH | `passive_vd_noi_dan_dieu_tuc`: `-15%` MP `[Auto]`, nhịp `2s` hồi `2.5% MaxMP & 1.5% MaxHP`. `passive_vd_thanh_hu_linh_bo`: thi triển `[Thân Pháp]` hoặc Né → `4s` `+15%` Tốc Đánh, `+12%` Tốc Chạy, hồi ngay `+5% MaxMP` (ICD `4s`). |
| `vo_dang_cuu_duong_cong` | **Võ Đang Cửu Dương Công** | `T3` Dương | Bậc `1` · `320` CH | `passive_vd_mien_ly_tang_cham`: `[Auto]` bỏ qua `10%` phòng thủ + cộng tối đa `+15%` sát thương theo tỷ lệ `MP/MaxMP`. `passive_vd_so_duong_ho_khi`: trúng đòn hoặc `[Q]` hồi `3.5% MaxMP` (ICD `1.5s`) + tạo `8% MaxHP` Ward `4s` (ICD `6s`). |
| `vo_dang_thai_cuc_than_cong` | **Thái Cực Thần Công** | `T4` Nhu | Bậc `2` · `780` CH | `passive_vd_thai_cuc_suc_the`: `1.5s` không đánh `+1` tầng (max `3`), `[Q]`/Né nạp `3` tầng, `[Auto]` trúng `+18%/tầng` toàn mục tiêu. `passive_vd_tinh_cong_hu_thuc`: `+15%` Phản Kích tự động (ICD `1.5s`), mọi Phản Kích & `[Q]` chắc chắn Bạo Kích `>= 1.5×` + hồi `5% MaxMP`. |
| `vo_dang_thuan_duong_vo_cuc` | **Thuần Dương Vô Cực Công** | `T5` Dương | Bậc `3` · `1,400` CH | `passive_vd_thuan_duong_chan_khi`: nhịp `2s` hồi `3% HP & 3.5% MP`, `+16%` Dương/Nhu, `-20%` Âm/Độc nhận, miễn chậm Tốc Đánh Hàn/Độc. `passive_vd_tu_tieu_tien_xa`: `[Auto]` lan `35%` Thuần Dương Khí + `+10%` Xuyên Giáp. `passive_vd_hau_ky_vo_cuc` (**`MainOnly`**): phản `20%` + `cleanPerfectChuThienCount` scale tới `+18%` Tốc Đánh & `-20%` MP `[Auto]` (`0` `EXCHANGE_PIANXIANG`). |

### 4.2. `7` Bí Kíp Võ Học (`manualCategory: 'martial_skill'` — `0` Chu Thiên, Lắp `[1] Auto` hoặc `[Space]` Thân Pháp — `v34VoDangSkillSpecs.ts`)

| Nhánh Vũ Khí | Khóa Vũ Khí | `Võ` (Bậc `0` · `80` CH) | `Tuyệt` (Bậc `1` · `280–300` CH) | `Trấn` (Bậc `3` · `1,150` CH) |
|---|---|---|---|---|
| **Kiếm Pháp** | `kiem` | `bk_vd_than_mon_thap_tam_kiem` *(Thần Môn Thập Tam Kiếm: `+8%` Bạo, `-12%` Tốc Đánh & `-10%` thương địch `3s`)* | `bk_vd_chan_vo_that_tiet_kiem` *(Chân Võ Thất Tiệt Kiếm — `300` CH: Nội Công phi kiếm `255px`, `12%` Xuyên Giáp, đòn thứ `7` giáng Đại Kiếm AoE)* | `bk_vd_thai_cuc_kiem` *(Thái Cực Kiếm Pháp — `165°`, `+20%` vs Cương/Boss, `3%` Vân Thuẫn max `15%`, **`[Q]` nội tại `parry_sword`** hóa giải + hồi `5%` MP + Ink-Taiji AoE + khựng)* |
| **Quyền Chưởng** | `quyen` | `bk_vd_mien_chuong` *(Võ Đang Miên Chưởng: Nội Công `10%` Xuyên Giáp, hồi `1.5% MaxMP`/đòn)* | `bk_vd_bat_quai_du_than_chuong` *(Bát Quái Du Thân Chưởng — `280` CH: luân phiên Âm/Dương, đòn thứ `2` nổ *Lưỡng Nghi Chấn* `+45%` + hồi `2% MaxHP`)* | `bk_vd_thai_cuc_quyen` *(Thái Cực Quyền — `-20%` Tốc Chạy & `-15%` Tốc Đánh, tới `+18%` theo `HP/MaxHP`, **`[Q]` nội tại `parry_vd_quyen_block`** 3 xung phản `du_long/du_than`)* |
| **Thân Pháp (`[Space]`)** | `any` | — | `bk_vd_the_van_tung` *(Thê Vân Tung — `220` CH: **`2` tích trữ**, `5.5s` hồi, `11 MP`, lướt xuyên Nội thương & `-20%` Tốc Chạy; nối lần #2 trong `2.5s` `+25%` cự ly & `50%` MP)* | — |

---

## 5. Chức Vị, Rời Phái & Hợp Đồng Save `v3` (`Rule A13`)

- **Chức vị:** *Ngoại Sơn Đệ Tử → Tử Tiêu Đạo Sĩ → Chân Võ Hộ Pháp → Chân Truyền Chấp Sự*.
- **Rời phái:** Hợp pháp (trả Tín Vật, trụ **`60s` `Chân Võ Thất Tiệt Trận`**) vs **Phản Phái** (`cleanPerfectChuThienCount = 0`, truy sát NPC tại Núi Võ Đang) — theo `v3.4` **`0` sect-lock trên Tâm Pháp & Bí Kíp đã học** (người chơi giữ nguyên toàn bộ sách đã sở hữu; chỉ `Tán Công` mới xóa và hoàn `80%` `Tâm Đắc + Võ Học`).
- **Slice Save (`validatePersistedState` trong `src/core/sect/modules/vo-dang/` — KHÔNG trùng lặp `unlockedMasteryFlags`):**
```typescript
export interface VoDangPersistedState {
  readonly sectNatures: readonly ['rou', 'yang'];
  readonly cleanPerfectChuThienCount: number; // Cap: postnatal 3 | innate 10 | grandmaster 30 | great_grandmaster 90 (dormant 120/150)
  readonly hiepNghiaTam: number;
  readonly taoHeartShattered: boolean;
  readonly lastWeeklyChoreBucket: number;     // utcWeekBucket(wallNowMs)
  readonly lawfulExitCleared: boolean;
}
```
- **Ranh giới Rule A13:** `0` nhánh `if (sectId === 'vo_dang')` ngoài `src/core/sect/modules/vo-dang/`.
