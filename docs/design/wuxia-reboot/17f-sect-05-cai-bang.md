# Phụ Lục 17F — Đặc Tả Môn Phái #5: Cái Bang (`Cương · Dương · Nhu · Chính / Giang Hồ`) (`v3.1.1`)

> **Phiên bản:** `v3.1.1 — Unified Wuxia` | **Tham chiếu code:** `src/core/sect/modules/cai-bang/` | **Liên chương:** [17 — Khung Môn Phái](./17-martial-sects-kim-dung.md), [10 — 5 Thiên Hướng & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ & Chợ 10%](./14-professions-production-market.md), [20 — Bếp/Hầm Rượu Gia Viên](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Hợp Đồng `identity` — Mạng Lưới Sơn Môn & NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v3.1.1`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'cai_bang'` | Đăng ký duy nhất qua `MartialSectRegistry`; `0` nhánh `if (sectId === 'cai_bang')`. |
| **`sectNatures`** | **`['gang', 'yang', 'rou']` (`Cương · Dương · Nhu`)** | Thiên Hạ Đệ Nhất Bang: Chưởng lực *Hàng Long* (`Cương · Dương`, mốc Bạo `10/15/21%` & khắc `Dương > Âm`) và Bổng pháp *Đả Cẩu* (`Nhu`, khắc `Nhu > Cương`). |
| **Tên hiển thị** | **Cái Bang** *(Thiên Hạ Đệ Nhất Bang)* | Chính Đạo / Giang Hồ Phóng Khoáng, trọng nghĩa khí. |
| **Sơn môn WS3D** | **Động Đình Đà (`Scene037`) & Phân Đà tại `5` Thành Trấn** | `relay_quan_son_cai_bang` (khóa khi mang **`Huyết Sát Lệnh`**, hoặc `dormantSatKhi > 0` ở Phase PvP `1A`). |

### 1.1. Phân Khu & NPC Nòng Cốt
1. **Bãi Động Đình Đà — Đấu Đài Đại Hội** *(An toàn)* — Khảo nghiệm nhập bang, đổi nhánh `Ô Y ↔ Tịnh Y` & tỷ thí `1 HP`.
2. **Động Đình Đà — Tụ Nghĩa Đường** *(An toàn)* — **Kiều Phong** & **Hồng Thất Công** trao Túi (`1→9` Túi) & truyền *Thiên Long Thần Công* / *Đả Cẩu Tâm Quyết*.
3. **Tửu Lâu Bình Dân & Bếp Cái Bang** *(An toàn)* — Kết nối trực tiếp **`Tửu Nghệ (0..200)`** & **Hầm Rượu / Bếp Gia Viên 3D** nạp nhanh `Hào Khí` & `Túy Hào`.
4. **Phân Đà Khất Cái Thành Trấn** *(Cả `5` Thành Trấn)* — **Hoàng Dung** điều phối **Tình Báo Khất Cái** & *Tịnh Y Phái*.
5. **Trận Địa Đả Cẩu** *(Đấu trường `0` Thể Lực & `0` Hoạt Lực)* — **Lỗ Hữu Cước** & **Toàn Quán Thanh** chủ trì **`Đả Cẩu Trận`** hoàn tục hoặc phát **`Huyết Sát Lệnh`**.

---

## 2. Hợp Đồng `entryTrial` — Nhập Bang & Phân Nhánh 2 Chiều `Ô Y vs Tịnh Y`

- **Điều kiện & Khảo nghiệm (`0` Thể Lực & `0` Hoạt Lực):** `martialSectId === null` → uống bát rượu nghĩa khí + giúp dân → thắng Trưởng Lão `6` Túi tại Hạnh Tử Lâm → chọn **`Ô Y` hoặc `Tịnh Y`**, nhận `1` Túi, Tâm Pháp nhập môn phù hợp (`Hỗn Thiên Công` cho `Ô Y` / `Đả Cẩu Tâm Quyết` cho `Tịnh Y`), và chọn `1` trong `3` Quyển Võ Công.
- **Chuyển đổi `Ô Y ↔ Tịnh Y` (2 chiều):** Cho phép đổi tại Đại Hội Động Đình Đà với cooldown tuần (`utcWeekBucket(wallNowMs)`) + nộp Cống Hiến, giữ nguyên số Túi và cập nhật giới hạn ô Chợ Ký Gửi (`8..17` ô).

---

## 3. Hợp Đồng `signatureMechanic` — `Khất Cái 1→9 Túi`, `Hào Khí & Túy Hào` & `Ô Y vs Tịnh Y`

1. **Mạng Lưới `Khất Cái Thiên Hạ` (`1 → 9` Túi & Tình Báo Độc Quyền):**
   - Trong cả **`WorldMode = 'solo'`** (đồng hồ `TimeAuthority` `LocalSharedResourceWorld` & `Sát Thủ Lệnh PvE`) lẫn **`Online Hub`**, đệ tử `3–9` Túi được báo sớm vị trí & đồng hồ hồi của mỏ hiếm, Thủ Lĩnh Vàng / Đại Boss Hoàng Kim trên **Thanh Phong Dẫn Lộ**: **`30s` đối với `Ô Y`** và **`60s` (Tình Báo Sâu) đối với `Tịnh Y`**!
2. **`Hào Khí Phần Thiên` (`0 → 100`) & `Túy Hào` (`Kiệt Khí` Đã Fix Ngưỡng `v3.1.1`):**
   - *(Ranh giới thuật ngữ: **`Hào Khí`** là cơ chế chiến đấu độc quyền của **Cái Bang**, hoàn toàn tách biệt với **`Tâm Trạng` (`0.85×..1.20×`)** của Dưỡng Thành Ch. #19!)*
   - Uống **Mỹ Tửu / Món Nướng (`Tửu Nghệ 0..200` & Gia Viên)** và cận chiến nạp nhanh `Hào Khí` → chạm `100` tung **`Long Ngâm Bộc Hỏa`** sát thương **Cương + Dương xuyên Nội Phòng** (tôn trọng sàn `0.25`).
   - **Cái giá kép:** Trong `Túy Hào` bị `-15%` Né/Đỡ; các chiêu *Hàng Long* ngốn MP lớn nhất game — hễ tung chiêu *Hàng Long* khiến **`currentMp < 10% MaxMP`** (tương thích 100% kiểm tra `currentMp >= cost` trước khi cast ở Ch. #08!) lập tức dính **`Kiệt Khí` (`2.5s` khóa `[2] W` & `[4] R`)**!
3. **Cán Cân `Ô Y Phái` vs `Tịnh Y Phái` (`v3.1.1`):**
   - **`Ô Y`:** Mở cực hạn **`Huyết Chiến Kháng Long`** (tăng tối đa **`+35%` Tổng Sát Thương** khi HP xuống **`<= 25% MaxHP`** — có trần cứng chống 1-hit!), thăng Túi nhanh; chịu luật *Bất Tích Tài* (**`-2` ô Chợ Ký Gửi**, sàn tối thiểu `8` ô; trong Solo nhận thêm phí cọc +0.5% tại Thương Hội nếu muốn tạo áp lực nhẹ).
   - **`Tịnh Y`:** Mở quyền học **`Đả Cẩu Tâm Quyết` (`Nhu`)** để chạy *Đả Cẩu Bổng Pháp* sạch phạt `×0.67` + **`+2` ô Chợ Ký Gửi** (**nâng trần từ `15 → 17` ô** không bị kẹp mất thưởng!) + Tình Báo Sâu `60s`; chịu phí thăng `7–9` Túi `+25%` Cống Hiến & kẹp trần thưởng theo máu mất ở `+15%`.

---

## 4. Hợp Đồng `heartMethods` — Tâm Pháp `1 Chủ + 1..3 Phụ`, Võ Kỹ Rời & Đặc Kỹ (`v3.1.1`)

### 4.1. Tâm Pháp Chủ / Phụ Trấn Phái (`sectExclusive: true`)
- **`caibang_hon_thien_cong` (Hỗn Thiên Công — `Cương`):** Nhập môn nhánh Chưởng (`Ô Y`), tăng `Căn Cốt` + `Tí Lực` + Ngoại Công.
- **`caibang_da_cau_tam_quyet` (Đả Cẩu Tâm Quyết — `Nhu`, `tinh_y` ưu tiên mở ngay lúc nhập bang):** Tăng `Thân Pháp` + `Nhu` + Phá Chiêu, giúp build *Đả Cẩu Bổng Pháp* đẩy **`GetMainPianxiang() === 'rou'`** dễ dàng mà **không bị phạt kép `-40%` + `×0.67` (`2A`)**!
- **`caibang_thien_long_than_cong` (Thiên Long Thần Công — `Dương · Cương`, `6` Túi+):** Tăng `Căn Cốt` / `Nội Lực`, giảm tiêu hao MP `[96]` *(trong trần tổng `<= 50%`)*, khuếch đại hiệu quả Mỹ Tửu (**Tửu Nghệ**) & rút ngắn `Kiệt Khí` (`2.5s → 1.5s`).

### 4.2. Ba Quyển Võ Học Mở Khóa Võ Kỹ Rời (`UnlockedMartialSkillDef`, `sectExclusive: true`)

| Quyển Tâm Pháp | Thiên Hướng (`5 Thiên Hướng`) | Khóa Vũ Khí Bắt Buộc (`6` Tinh Thông) | Chiêu Thức Rời Mở Trên Cây Mạch (`[1] Auto · [2] W · [3] E · [4] R · [Q] Đỡ`) |
|---|---|---|---|
| **1. Hàng Long Thập Bát** (`caibang_hang_long_thap_bat`) | **`Cương · Dương`** (`gang`, `yang`) | **`quyen`** *(Thủ Sáo / Tay Không)* | **`[1]` Kiến Long Tại Điền** · **`[2]` Phi Long Tại Thiên** · **`[3]` Tiềm Long Vật Dụng** *(`['quyen', 'any']`)* · **`[4]` Kháng Long Hữu Hối** *(ngốn MP lớn, bùng nổ theo `% HP` mất trần `+35%`, khắc **`Dương > Âm`**)* · **`[Q]` Long Chiến Vu Dã** |
| **2. Đả Cẩu Bổng Pháp** (`caibang_da_cau_bong_phap`) | **`Nhu`** (`rou`) | **`con`** *(Đả Cẩu Bổng / Trượng)* | **`[1]` Triền Tự Bổng Quyết** · **`[2]` Bán Tự Quét Ngã** *(hất ngã & Tước Khí Giới `1.5s`)* · **`[3]` Thiêu Dẫn Xuyên Trận** *(`['con']`)* · **`[4]` Thiên Hạ Vô Cẩu** *(khắc **`Nhu > Cương`**; vận chung *Đả Cẩu Tâm Quyết* `Nhu` để `GetMainPianxiang() === 'rou'` không dính `×0.67`!)* · **`[Q]` Phong Tự Bổng Cách** |
| **3. Túy Hỏa Liên Hoa** (`caibang_tuy_hoa_lien_hoa`) | **`Dương`** (`yang`) | **`quyen`** *(Thủ Sáo / Tửu Hồ Lô)* | **`[1]` Liên Hoa Hỏa Chưởng** · **`[2]` Phun Tửu Thành Hỏa** *(Vùng Dương Viêm `4s` tích pha tick `2.0s` liên tục)* · **`[3]` Túy Bộ Đảo Điên** *(`['quyen', 'any']`)* · **`[4]` Bát Tiên Phần Thiên** · **`[Q]` Túy Ngọa Hoành Thân** |

### 4.3. Bể Đặc Kỹ Cái Bang (`Shared Passive Pool`)
- `cb_hang_long_liet_diem`, `cb_da_cau_bat_quyet`, `cb_tuy_y_hao_khi`, **`cb_khieu_hoa_ke_khi`** *(kéo dài & tăng buff Dược Thiện / Mỹ Tửu từ `Tửu Nghệ` & Gia Viên)*, `cb_nguoi_an_may_tinh_bao`, `cb_hon_thien_bat_khuat`.

---

## 5. Chức Vị, Rời Phái (`Huyết Sát Lệnh`) & Hợp Đồng Save `v3` (`Rule A13`)

- **Chức vị:** `1–3` Túi (*Đệ Tử Phân Đà*) → `4–6` Túi (*Chấp Sự Tứ Hải*) → `7–8` Túi (*Đường Chủ Khất Cái*) → `9` Túi (*Đại Trưởng Lão*).
- **Rời phái:** Hợp pháp (trả Túi + `Tam Đao Tam Bổng` + phá **`Đả Cẩu Trận`**) vs **Phản Bang (`Huyết Sát Lệnh`)** (tại `'solo'`: đội **NPC Chấp Pháp Cái Bang** phục kích định kỳ tại cổng Thành Trấn cho tới khi chuộc tội; khóa `relay_quan_son_cai_bang`, khắc `betrayalRecord`) — cả hai tự tháo sạch đồ `sectExclusive: true` và **đều cho phép Tán Công hoàn `80%` `netPaidInsight`** (Ch. #17 §2).
- **Slice Save (`validatePersistedState` trong `src/core/sect/modules/cai-bang/` — KHÔNG trùng lặp `unlockedMasteryFlags`):**
```typescript
export interface CaiBangPersistedState {
  readonly sectNatures: readonly ['gang', 'yang', 'rou'];
  readonly branch: 'o_y' | 'tinh_y';
  readonly pouchCount: number;                 // 1..9
  readonly lastBranchSwitchWeekBucket: number; // utcWeekBucket(wallNowMs)
  readonly bloodKillOrderActive: boolean;
  readonly lawfulExitCleared: boolean;
}
```
- **Ranh giới Rule A13:** Chợ Ký Gửi (Supabase RPC), Tình Báo & Chiến Đấu chỉ giao tiếp qua `MartialSectKit` (`0` nhánh `if (sectId === 'cai_bang')`).
