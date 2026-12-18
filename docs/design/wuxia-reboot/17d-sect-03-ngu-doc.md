# Phụ Lục 17D — Đặc Tả Môn Phái #3: Ngũ Độc Giáo (`Độc · Âm · Tà Phái`) (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `src/core/sect/modules/ngu-doc/` | **Liên chương:** [17 — Khung Môn Phái](./17-martial-sects-kim-dung.md), [10 — 5 Thiên Hướng & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ & Chợ Ký Gửi](./14-professions-production-market.md), [16 — `1A` Dormant `Sát Khí`](./16-multiplayer-and-map-studio.md).

---

## 1. Hợp Đồng `identity` — Sơn Môn Tà Phái & NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v3.1.1`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'ngu_doc'` | Đăng ký duy nhất qua `MartialSectRegistry`; `0` nhánh `if (sectId === 'ngu_doc')`. |
| **`sectNatures`** | **`['du', 'yin']` (`Độc · Âm`)** | Độc Tông Miêu Cương: Độc trùng DoT (**Độc**, hệ số **`+0.42` trung lập dương** với MỌI nhánh) + Thâm hàn cắt hồi phục (**Âm**). |
| **Tên hiển thị** | **Ngũ Độc Giáo** | Tà Phái / Độc Tông Miêu Cương, trọng thực lực & Dĩ Độc Công Độc. |
| **Sơn môn WS3D** | **Vạn Độc Quật — Miêu Cương (`Scene103`)** | Dựng bằng Map Creation Studio (`tools/map-creation-studio/`). |
| **Dịch Trạm WWM** | **`relay_mieu_cuong_van_doc`** | Khóa khi mang án `Phản Giáo` *(và giữ sẵn đặc quyền trú ẩn tên Đỏ cho Phase PvP `1A` tương lai)*. |

### 1.1. Phân Khu Quật & NPC Nòng Cốt
1. **Thử Độc Nhai & Độc Chướng Lâm** *(Vùng Khảo Nghiệm)* — Vượt chướng hái độc thảo.
2. **Ngũ Độc Tổng Đàn** *(An toàn Tà Phái)* — **Giáo Chủ Lam Phượng Hoàng** quản lý môn phái & Cửa hàng nội bộ Ngũ Độc (miễn thuế `+20%`).
3. **Vạn Cổ Dưỡng Trùng Quật** *(An toàn)* — **Thủ Quật Dưỡng Cổ Trưởng Lão** quản lý nuôi linh trùng **`Bản Mệnh Cổ`** *(cơ chế độc quyền Ngũ Độc, hoàn toàn tách biệt với Thần Binh đã đưa về `legacy/`; nuôi bằng `Hoạt Lực`/dược liệu, `0` Thể Lực)*.
4. **Thủy Ngân Độc Lư & Mật Tửu Phường** *(An toàn)* — **Cựu Giáo Chủ Hà Hồng Dược** bào *Giải Cổ Đan* & ủ ***Ngũ Bảo Hoa Mật Tửu*** (kết hợp **Độc Thuật · Y Thuật · Tửu Nghệ** & **Tiểu Viện Gia Viên 3D**).
5. **Kim Xà Huyền Động** *(Đấu trường `0` Thể Lực & `0` Hoạt Lực)* — **Hà Thiết Thủ** & **Tề Vân Ngao** chủ khảo nhập môn, `Vạn Độc Thí Luyện` và truy bắt Phản Giáo.

---

## 2. Hợp Đồng `entryTrial` — Tự Do Gia Nhập (`0` Thể Lực & `0` Hoạt Lực)

- **Điều kiện:** `martialSectId === null` (chỉ từ chối người từng phản bội chính Ngũ Độc Giáo).
- **Khảo nghiệm `3` bước (`Thử Độc Nhập Giáo`):** Hái độc thảo qua Chướng Lâm → thắng hộ vệ *Kim Xà Huyền Động* → uống *Ngũ Bảo Hoa Mật Tửu*, nhận **`Miêu Cương Dẫn Cổ`**, chọn `1` trong `5` linh trùng **`Bản Mệnh Cổ`** và chọn `1` trong `3` Quyển Võ Công mở đầu.

---

## 3. Hợp Đồng `signatureMechanic` — `Ngũ Cổ Độc Dẫn`, `Bản Mệnh Cổ` & `Độc Chướng Nội Thân` (`1A` PvE Live)

1. **Năm Cổ Ấn Thực Chiến (nhịp `2.0s` = `1 lượt` trên đồng hồ `60Hz`):**
   - **Kim Xà Cổ:** DoT **Thiên Hướng Độc (`du`)** cộng dồn nhiều tầng, scale theo điểm `Độc` & **Độc Thuật (`0..200`)**.
   - **Xích Yết Cổ:** Giảm **Nội Phòng (`[46]`)** mục tiêu (tôn trọng sàn `0.25` Ch. #10).
   - **Ngô Công Cổ:** Làm chậm (`Slow`) & giật tê liệt ngắn.
   - **Băng Tàm Cổ:** Cắt **`-50%` hiệu lực Hồi Phục / Y Thuật / Hút Máu (`healingEffectiveness`)** trên mục tiêu (đại kỵ build hồi phục & mốc Dương `2.0s`).
   - **Thiềm Thừ Cổ:** Khi hạ gục / kích nổ, **lan toàn bộ Cổ Ấn** sang địch xung quanh (cộng hưởng aura **Độc Vực mốc `150`**).
2. **Nuôi linh trùng `Bản Mệnh Cổ` (`0` Thể Lực chiến đấu):** Dùng độc thảo & dược liệu thu hoạch bằng **`Hoạt Lực`** (Gia Viên 3D & Hoang Dã) + **Độc Thuật / Y Thuật** giữ trạng thái *Cổ Sung Mãn* tăng hiệu lực DoT Độc.
3. **Thanh `Độc Chướng Nội Thân` (`docChuong ∈ [0, 100]` — Kích `Hung Cổ Khát Huyết` 100% PvE/Solo theo `Quyết định 1A`!):**
   - **`30 .. 75` (*Vùng Ngọt — Kích `Hung Cổ Khát Huyết`*):** Tự động bật **`Hung Cổ Khát Huyết`** (`+12%..18%` Sát Thương Độc, `+20%` Phạm Vi Lan Cổ & `+6%` Tốc Chạy) hoạt động **100% trong Solo/PvE** mà không cần `Sát Khí`!
   - **`> 80` (*Cổ Phản Thệ Chủ*):** Tự rút **`2.5% MaxHP / nhịp 2.0s` (sàn `1 HP`)** và `-30%` hiệu lực thuốc **Y Thuật**! Xả bằng **`Dẫn Độc Công Tâm`** hoặc ***Ngũ Bảo Hoa Mật Tửu*** (**Tửu Nghệ**).
4. **Cái Giá Tà Phái (`v3.1.1` — Đã Đồng Bộ `1A` & Sửa Thuế Kép):**
   - **Lợi:** Ma trận **`Độc` `+0.42` trung lập với mọi Thiên Hướng** (dễ phối Phụ Tâm Pháp đa hệ nhất game!); cắt hồi phục cực mạnh với *Băng Tàm Cổ*; có Thương Hội nội bộ ngay tại Vạn Độc Quật.
   - **Hại:** Thân mỏng, sát thương trễ, kỵ mạnh đối thủ hệ **`Dương`** (`Dương > Âm` tới `×1.45`), tốn vật tư nuôi Cổ; **phụ thu `+20%` hàng phổ thông tại 4 Thành Trấn Chính Đạo** *(chỉ tính trên hàng NPC thường, KHÔNG cộng dồn nhân kép lên phụ phí Solo `+20..35%` và miễn hoàn toàn tại **Vạn Độc Quật** lẫn **Ô Nham Biên Trấn**!)*; rời sạch phải uống **`Giải Cổ Đan` + thắng `Vạn Độc Thí Luyện`**. *(Lưu ý `1A`: `Sát Khí` & `Phạt Mức A` đang Dormant chờ Phase PvP.)*

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp `1 Chủ + 1..3 Phụ`, Võ Kỹ Rời & Đặc Kỹ (`v3.1.1`)

### 4.1. Tâm Pháp Chủ / Phụ Trấn Phái (`sectExclusive: true`)
- **`ngudoc_mieu_cuong_dan_co` (Miêu Cương Dẫn Cổ — `Độc`):** Nhập môn, cộng `Thân Pháp` + `Độc` (`du`), ổn định Chu Thiên.
- **`ngudoc_ngu_tien_doc_kinh` (Ngũ Độc Độc Kinh — `Độc · Âm`, Cổ Sư+):** Đẩy nhanh mốc **Độc (`30/70/130/150` — Độc Vực)** & **Âm**, mở Quán Thông *Cáp Mô Chi Thiên* (xuyên Nội Phòng, tôn trọng sàn `0.25`) và giảm tốc độ quá tải `Độc Chướng`.

### 4.2. Ba Quyển Võ Học Mở Khóa Võ Kỹ Rời (`UnlockedMartialSkillDef`, `sectExclusive: true`)

| Quyển Tâm Pháp | Thiên Hướng (`5 Thiên Hướng`) | Khóa Vũ Khí Bắt Buộc (`6` Tinh Thông) | Chiêu Thức Rời Mở Trên Cây Mạch (`[1] Auto · [2] W · [3] E · [4] R · [Q] Đỡ`) |
|---|---|---|---|
| **1. Kim Xà Tỏa Hồn** (`ngudoc_kim_xa_toa_hon`) | **`Độc`** (`du`) | **`amkhi`** *(cán roi tĩnh `wp5008a` + dây xích `[PROC]` 3D ribbon)* | **`[1]` Ngô Công Liên Hoàn** · **`[2]` Thiết Câu Câu Hồn** · **`[3]` Xà Ảnh Du Thân** *(`['amkhi', 'any']`)* · **`[4]` Vạn Xà Phược Trận** · **`[Q]` Kim Xà Triền Thân** |
| **2. Hàm Sa Xạ Ảnh** (`ngudoc_ham_sa_xa_anh`) | **`Độc · Âm`** (`du`, `yin`) | **`amkhi`** *(Ống Châm / Ám Khí `wp5025a`)* | **`[1]` Vô Ảnh Độc Châm** · **`[2]` Băng Tàm Phun Sương** *(`-50%` hồi phục)* · **`[3]` Thiềm Ảnh Độn Bộ** *(`['amkhi', 'any']`)* · **`[4]` Hàm Sa Mãn Thiên** · **`[Q]` Độc Vụ Độn Ảnh** |
| **3. Vạn Cổ Thực Tâm** (`ngudoc_van_co_thuc_tam`) | **`Độc · Âm`** (`du`, `yin`) | **`quyen`** *(Thủ Sáo / Trảo)* | **`[1]` Xích Yết Độc Trảo** · **`[2]` Dẫn Độc Công Tâm** *(xả `20` `Độc Chướng`)* · **`[3]` U Minh Mị Ảnh** *(`['quyen', 'any']`)* · **`[4]` Ngũ Độc Quy Nguyên** · **`[Q]` Hủ Cốt Cách Trảo** |

### 4.3. Bể Đặc Kỹ Ngũ Độc (`Shared Passive Pool`)
- `nd_ngu_co_cong_huong` (cộng hưởng `Độc Thuật 0..200`), `nd_thien_doc_bat_xam` (`+15` Kháng Nội Độc cộng thêm trên nền `Kháng_Độc = Độc`), `nd_thiem_thu_lan_doc`, `nd_kim_xa_moc_xich`, `nd_bang_tam_tuyet_mach`, `nd_di_doc_cong_doc`.

---

## 5. Chức Vị, Rời Phái & Hợp Đồng Save `v3` (`Rule A13`)

- **Chức vị:** *Thử Độc Giáo Đồ → Cổ Sư Miêu Cương → Ngũ Độc Đường Chủ → Hộ Pháp Thánh Đàn*.
- **Rời phái:** Hợp pháp (*Giải Cổ Đan* + *Vạn Độc Thí Luyện*) vs **Phản Giáo** (debuff `Vạn Cổ Phản Phệ`, khóa `relay_mieu_cuong_van_doc`, truy sát NPC Miêu Cương) — cả hai tự tháo sạch đồ `sectExclusive: true` và **đều cho phép Tán Công hoàn `80%` `netPaidInsight`** (Ch. #17 §2).
- **Slice Save (`validatePersistedState` trong `src/core/sect/modules/ngu-doc/` — đổi prefix sạch `sectGu*` tránh trùng chữ `natal*` & bỏ `unlockedMasteryFlags`):**
```typescript
export type NguDocAncientBugType = 'kim_xa' | 'xich_yet' | 'ngo_cong' | 'bang_tam' | 'thiem_thu';

export interface NguDocPersistedState {
  readonly sectNatures: readonly ['du', 'yin'];
  readonly sectGuInsectType: NguDocAncientBugType; // Linh trung Ban Menh Co cua Ngu Doc
  readonly sectGuFedUntilMs: number;
  readonly antiVenomDesertionDebuffActive: boolean;
  readonly lastWeeklyChoreBucket: number;         // utcWeekBucket(wallNowMs)
  readonly lawfulExitCleared: boolean;
}
```
- **Ranh giới Rule A13:** `0` nhánh `if (sectId === 'ngu_doc')` ngoài `src/core/sect/modules/ngu-doc/`.
