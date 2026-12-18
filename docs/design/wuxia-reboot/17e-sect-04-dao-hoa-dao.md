# Phụ Lục 17E — Đặc Tả Môn Phái #4: Đào Hoa Đảo (`Âm · Nhu · Bát Quái Chuyển Hóa · Trung Lập`) (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `src/core/sect/modules/dao-hoa-dao/` | **Liên chương:** [17 — Khung Môn Phái](./17-martial-sects-kim-dung.md), [10 — 5 Thiên Hướng & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ (`0..200`)](./14-professions-production-market.md), [19 — Dưỡng Thành (`Tinh Lực`)](./19-duong-thanh-tale-of-wuxia.md), [20 — Tiểu Viện Gia Viên 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Hợp Đồng `identity` — Sơn Môn Kỳ Môn & NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v3.1.1`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'dao_hoa_dao'` | Đăng ký duy nhất qua `MartialSectRegistry`; `0` nhánh `if (sectId === 'dao_hoa_dao')`. |
| **`sectNatures`** | **`['yin', 'rou']` (`Âm · Nhu`)** | Kỳ Môn Đông Tà: Âm Luật Bích Hải (**Âm**), Thân Pháp Lạc Anh (**Nhu**, khắc **`Nhu > Cương`**) + **`EXCHANGE_PIANXIANG` (`3A`)** trong `Sinh/Khai Môn`. |
| **Tên hiển thị** | **Đào Hoa Đảo** | Trung Lập (Ẩn Thế Kỳ Môn — Đông Tà Hoàng Dược Sư). |
| **Sơn môn WS3D** | **Đảo Đào Hoa (`Scene031_03`) & Quy Vân Trang** | `relay_dong_hai_dao_hoa` (khóa vĩnh viễn khi dính **`Đoạn Cân Lệnh`**). |

### 1.1. Phân Khu & NPC Nòng Cốt
1. **Bến Đò Đông Hải & Rừng Đào Mê Trận** *(Vùng Khảo Nghiệm)* — **Trình Anh** hướng dẫn vượt *Sinh Môn*.
2. **Tích Thúy Am & Thanh Âm Đình** *(An toàn)* — **Đông Tà Hoàng Dược Sư** khảo nghiệm tiếng tiêu *Bích Hải*, truyền *Cửu Cung Kỳ Môn* & ban *Đoạn Cân Lệnh*.
3. **Thư Các Cầm–Kỳ & Bách Nghệ Phường** *(An toàn)* — **Hoàng Dung** & **Phùng Mặc Phong** theo dõi **`Lục Nghệ Nhập Đạo`** (`6` Lục Nghệ `0..200`) và tinh chế **`Cửu Hoa Ngọc Lộ Hoàn` (`isBound: true`)**.
4. **Cửu Cung Kỳ Môn Đấu Đài** *(Đấu trường `0` Thể Lực & `0` Hoạt Lực)* — Bài khảo **`Cửu Cung Đào Hoa Đại Trận`** xin rời phái hợp pháp.
5. **Quy Vân Trang — Bờ Thái Hồ** *(An toàn)* — **Lục Thừa Phong** quản lý Ngoại Môn & truy bắt kẻ mang án *Đoạn Cân Lệnh*.

---

## 2. Hợp Đồng `entryTrial` — `Tam Khảo Đào Hoa` (`0` Thể Lực & `0` Hoạt Lực)

- **Điều kiện:** `martialSectId === null`, không có tiền án phản bội Đào Hoa Đảo *(không yêu cầu danh vọng Chính Đạo)*.
- **Chuỗi `Tam Khảo Đào Hoa`:**
  1. **Giải `Đào Hoa Mê Trận`:** Tìm đúng **`Sinh Môn`** trên đồ hình Bát Quái vào Tích Thúy Am.
  2. **Trụ Nhịp Tiếng Tiêu `Bích Hải` (`30s`):** Giữ thanh `Nhiễu Tâm` không chạm ngưỡng mất kiểm soát.
  3. **Dâng Thành Phẩm `Lục Nghệ`:** Tự chế tạo `1` thành phẩm tinh xảo từ **BẤT KỲ nghệ nào trong `6` Lục Nghệ (`0..200`)** *(bao gồm Đồ rèn Công Tượng, Đan Y/Độc Thuật, Dược Thiện/Mỹ Tửu, Dây Đàn/Nhạc Phổ Cầm Nghệ, hoặc Kỳ Phổ/Bàn Cờ Kỳ Nghệ — Ch. #14!)* → nhận **`Đông Hải Bích Ba`** và chọn `1` trong `3` Quyển Võ Công.

---

## 3. Hợp Đồng `signatureMechanic` — Bốn Bản Sắc Độc Nhất Của Đông Tà (`v3.1.1`)

1. **① `Bát Quái Bát Môn` & `EXCHANGE_PIANXIANG` (`Quyết định 3A`):**
   - Trải **Đồ Hình Bát Quái `8` Cửa** (`8s`): địch đứng `Tử/Kinh Môn` bị *Mê Trận* và chịu `+10%..16%` sát thương; bản thân bước vào `Sinh/Khai Môn` sinh **`Ảo Ảnh Đào Hoa`** (`Độn Giáp Hoán Vị`) và bật **`EXCHANGE_PIANXIANG`** trong **`4.0s` (ICD `10s`)** qua `combatGaugeHook` — **MIỄN phạt `×0.67` (`2A`) và cộng dồn sức mạnh đa Thiên Hướng theo công thức `3A` ($\sum \text{Base}_i \times 0.85$)**! *(Không ghi đè bẻ hệ sang `Dương > Âm` trên chiêu thuần Âm; khuyến khích phối chiêu đa hệ sáng tạo.)*
2. **② `Bích Hải Triều Sinh` — Âm Luật So `Ngộ Tính / Nội Lực` (`Nhiễu Tâm` vs `Âm Khí Phản Phệ`):**
   - Kênh dẫn `2.5s` đốt Nội Lực đối phương (đẩy đối thủ vào vùng bị áp chế Nội Lực `0.795^k` tại Bước 9 Ch. #10!), tích `Nhiễu Tâm (0..100)` → đầy thanh gây **`Tâm Thần Thất Thủ` (`2.0s`)**. Hiệu lực cộng hưởng với **`Cầm Nghệ (0..200)`** & Tinh Thông **`amluat` (`0..200`)**!
   - **Rủi ro thật (Miễn khi tự hủy `v3.1.1`):** Lúc thổi tiêu giảm `-45%` tốc chạy; **CHỈ khi bị ĐỊCH ngắt ngang** Kênh Dẫn mới dính **`Âm Khí Phản Phệ` (Tự Trầm Mặc `2.0s` + mất MP)** — người chơi chủ động bấm **`[Q]` hoặc `[3] E` tự hủy kênh dẫn hoàn toàn an toàn, KHÔNG bị phạt!**
3. **③ `Lục Nghệ Nhập Đạo` (`6` Lục Nghệ `0..200`) & `Cửu Hoa Ngọc Lộ Hoàn` (`isBound: true`):**
   - Đọc trực tiếp số Lục Nghệ đạt ngưỡng **`>= 100 / 200`** từ `sixArtsHomestead.sixArts` (KHÔNG lưu trùng vào slice môn phái!): mỗi nghệ đạt `>= 100` (từ nghệ thứ 2 → thứ 6, tối đa `6` nghệ) thưởng **`+3` `Ngộ Tính`** *(tối đa `+18` `Ngộ Tính`, nằm gọn trong trần `Ngộ Tính 40/80/140/200` Ch. #10!)*, tăng bán kính *Bát Quái 8 Cửa* và giảm nguyên liệu phụ khi tinh chế.
   - **Công thức `isBound: true` (chặn bán Chợ ở cả Core & SQL):** Phối dược liệu (**Y Thuật**) + nông sản (**Tiểu Viện 3D**) chế **`Cửu Hoa Ngọc Lộ Hoàn`** (hồi HP + MP & giải 1 Khống Chế / `Nhiễu Tâm`).
4. **④ Cái Giá Trung Lập:** Không cấm rượu/thịt, không phạt thuế (`0%` ở cả 5 thành); bù lại không có đặc quyền Truy Nã Chính Đạo, và ai lười luyện `6` Lục Nghệ sẽ hụt trần *Lục Nghệ Nhập Đạo*.

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp `1 Chủ + 1..3 Phụ`, Võ Kỹ Rời & Đặc Kỹ (`v3.1.1`)

### 4.1. Tâm Pháp Chủ / Phụ Trấn Phái (`sectExclusive: true`)
- **`daohoa_dong_hai_bich_ba` (Đông Hải Bích Ba — `Âm · Nhu`):** Nhập môn, tăng `Ngộ Tính` + `Thân Pháp`, mở *Bát Quái Trận*.
- **`daohoa_cuu_cung_ky_mon` (Cửu Cung Kỳ Môn — `Âm · Nhu`, Đệ Tử Đông Tà+):** Kéo dài hiệu lực **`EXCHANGE_PIANXIANG`** trong `Sinh/Khai Môn` (`4.0s → 6.0s`), dễ căn **Càn Khôn / Hỗn Nguyên** cùng Bát Mạch Điều Khí.

### 4.2. Ba Quyển Võ Học Mở Khóa Võ Kỹ Rời (`UnlockedMartialSkillDef`, `sectExclusive: true`)

| Quyển Tâm Pháp | Thiên Hướng (`5 Thiên Hướng`) | Khóa Vũ Khí Bắt Buộc (Chuẩn 1:1 từng chiêu) | Chiêu Thức Rời Mở Trên Cây Mạch (`[1] Auto · [2] W · [3] E · [4] R · [Q] Đỡ`) |
|---|---|---|---|
| **1. Bích Hải Triều Sinh** (`daohoa_bich_hai_trieu_sinh`) | **`Âm`** (`yin`) | **`amluat`** *(Ngọc Tiêu `wp7012` / Cổ Cầm)* | **`[1]` Ngọc Tiêu Điểm Khí** · **`[2]` Bích Hải Khúc** *(kênh dẫn `2.5s`; tự bấm `[Q]`/`[3]` hủy an toàn)* · **`[3]` Lạc Hoa Độn Ảnh** *(`['amluat', 'any']`)* · **`[4]` Cửu Cung Kỳ Môn** *(trải Bát Quái `8` Cửa & bật `EXCHANGE_PIANXIANG`)* · **`[Q]` Tiêu Âm Phản Chấn** |
| **2. Đạn Chỉ Lan Hoa** (`daohoa_dan_chi_lan_hoa`) | **`Âm · Nhu`** (`yin`, `rou`) | Tách chuẩn trên từng chiêu (`quyen` vs `amkhi`) | **`[1]` Lan Hoa Phất Huyệt** *(`['quyen']`)* · **`[2]` Đạn Chỉ Xuyên Vân** *(`['quyen']`)* · **`[3]` Độn Giáp Hoán Vị** *(`['any']` đổi chỗ với *Ảo Ảnh Đào Hoa*)* · **`[4]` Mãn Thiên Tinh Đẩu** *(`['amkhi']` 5 phát Thiết Liên Tử nảy qua dấu Huyệt)* · **`[Q]` Phất Huyệt Tá Kình** *(`['quyen']`)* |
| **3. Lạc Anh Bích Ba** (`daohoa_lac_anh_bich_ba`) | **`Nhu`** (`rou`) | **`kiem`** *(Ngọc Tiêu Kiếm)* | **`[1]` Lạc Anh Phất Liễu** · **`[2]` Tảo Diệp Liên Hoàn** · **`[3]` Đạp Ba Lăng Hư** *(`['kiem', 'any']`)* · **`[4]` Ngọc Tiêu Lạc Anh** *(khắc **`Nhu > Cương`** tới `×1.45`)* · **`[Q]` Bích Ba Kiếm Cách** |

### 4.3. Bể Đặc Kỹ Đào Hoa Đảo (`Shared Passive Pool`)
- `dh_ky_mon_bat_quai` (cộng hưởng **Kỳ Nghệ `0..200`**), `dh_bich_hai_am_luat` (cộng hưởng **Cầm Nghệ `0..200`**), `dh_lan_hoa_diem_huyet`, `dh_luc_nghe_thong_thien`, `dh_ao_anh_dao_hoa`, `dh_bat_quai_chuyen_hoa` *(+`10%` Tổng Sát Thương đòn kế tiếp khi đang trong cửa sổ `EXCHANGE_PIANXIANG` `Sinh/Khai Môn`)*.

---

## 5. Chức Vị, Rời Phái (`Đoạn Cân Lệnh`) & Hợp Đồng Save `v3` (`Rule A13`)

- **Chức vị:** *Khách Thanh Đảo → Ngoại Môn Quy Vân → Đệ Tử Đông Tà → Chân Truyền Bát Quái*.
- **Rời phái:** Hợp pháp (trả Đồ Phổ + tự giải **`Cửu Cung Đào Hoa Đại Trận`**) vs **Phản Phái (`Đoạn Cân Lệnh`)** (debuff `Gân Mạch Tổn Thương`, khóa `relay_dong_hai_dao_hoa`, Quy Vân Trang truy sát NPC) — cả hai tự tháo sạch đồ `sectExclusive: true` và **đều cho phép Tán Công hoàn `80%` `netPaidInsight`** (Ch. #17 §2).
- **Slice Save (`validatePersistedState` trong `src/core/sect/modules/dao-hoa-dao/` — KHÔNG lưu trùng `masteredSixArtsCount` hay `unlockedMasteryFlags`):**
```typescript
export interface DaoHoaDaoPersistedState {
  readonly sectNatures: readonly ['yin', 'rou'];
  readonly jiuHuaPillsBoundCount: number; // isBound: true (cam ban Cho Ky Gui)
  readonly doanCanLenhActive: boolean;
  readonly lastWeeklyChoreBucket: number; // utcWeekBucket(wallNowMs)
  readonly lawfulExitCleared: boolean;
}
```
- **Ranh giới Rule A13:** `0` nhánh `if (sectId === 'dao_hoa_dao')` ngoài `src/core/sect/modules/dao-hoa-dao/`.
