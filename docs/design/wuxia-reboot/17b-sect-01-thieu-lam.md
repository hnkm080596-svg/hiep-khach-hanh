# Phụ Lục 17B — Đặc Tả Môn Phái #1: Thiếu Lâm Tự (`Cương · Dương · Chính Đạo` · `4` Tâm Pháp + `10` Bí Kíp) (`v3.4`)

> **Phiên bản:** `v3.4 — Full 33 Active Skills, [Space] Thân Pháp & 14 Realtime Heart Methods` | **Tham chiếu code:** `src/core/sect/modules/thieu_lam/thieuLamModule.ts`, `src/core/combat/XinfaPassiveRuntimeV34.ts`, `src/data/xinfa/v34ThieuLamSkillSpecs.ts` | **Liên chương:** [05 — `14` Tâm Pháp + `27` Bí Kíp](./05-cultivation-realms-heart-methods.md), [08A — Chi Tiết 14 Tâm Pháp & 27 Bí Kíp](./08a-jianghu1-xinfa-skills-complete-port.md), [17 — Khung Môn Phái Rule A13](./17-martial-sects-kim-dung.md).

> **Danh Mục Tàng Kinh Các Thiếu Lâm (`v3.4` — `14` Quyển = `4` Tâm Pháp + `10` Bí Kíp Võ Học):**
> - **4 Tâm Pháp Nội Công (`heart_method`):** `thieu_lam_thien_tong_van_thu` (*Thiền Tông Văn Thư*, alias save cũ `thieu_lam_la_han_phuc_ma_cong`, T2 Cương), `thieu_lam_kim_chung_trao` (*Kim Chung Tráo*, T3 Cương — Ward 15% + phản 15% + vỡ khiên nổ AoE, KHÔNG phải Parry `[Q]`), `thieu_lam_cuu_duong_cong` (*Thiếu Lâm Cửu Dương Công*, T4 Dương), `thieu_lam_dich_can_kinh` (*Dịch Cân Kinh*, T5 Cương — `0` `EXCHANGE_PIANXIANG`, miễn khống chế/độc, Bàn Nhược Phá Chướng, Tẩy Tủy Bất Hoại nổ `30%` Phật Quang AoE mỗi đòn `[Auto]`).
> - **10 Bí Kíp Võ Học (`martial_skill`, `bk_tl_*`):** Đao (`bk_tl_phuc_ma_dao` Võ → `bk_tl_thien_truc_tuyet_dao` Tuyệt → `bk_tl_tam_gioi_quy_thien` Trấn), Quyền (`bk_tl_la_han_quyen` Võ → `bk_tl_dai_luc_kim_cang_chuong` Tuyệt → `bk_tl_ban_nhuoc_chuong` Trấn), Côn (`bk_tl_vi_da_con` Võ → `bk_tl_phong_ma_truong` Tuyệt → `bk_tl_phuc_ma_thap_bat_con` Trấn), Thân Pháp (`bk_tl_nhat_vi_do_giang`). `SHAOLIN_V3_PASSIVE_LE_KHI_WEIGHTS` đã đồng bộ 100% ID thiên phú mới.

---

## 1. Hợp Đồng `identity` — Sơn Môn & NPC Chuẩn Kim Dung

| Thuộc tính | Giá trị chốt (`v3.4`) | Ghi chú kiến trúc |
|---|---|---|
| **`sectId`** | `'thieu_lam'` | Đăng ký duy nhất qua `MartialSectRegistry`; `0` nhánh cứng `if (sectId === 'thieu_lam')`. |
| **`sectNatures`** | **`['gang', 'yang']` (`Cương · Dương`)** | Bản sắc Thiền Võ: Kiên Cố Bất Hoại (**Cương**) & Chí Dương Phục Ma (**Dương**); hưởng ma trận bổ trợ `+0.40/+0.39` & khắc chế **`Dương > Âm`**. |
| **Tên hiển thị** | **Thiếu Lâm Tự (Thiếu Lâm Phái)** | Chính đạo **Thái Sơn Bắc Đẩu**, đề cao Thiền–Võ nhất như. |
| **Sơn môn WS3D** | **Núi Tung Sơn — Thiếu Thất Sơn (`Scene102`)** | Dựng bằng Map Creation Studio (`tools/map-creation-studio/`). |
| **Dịch Trạm WWM** | `relay_tung_son_thieu_lam` | Khóa Fast Travel nếu mang án `Phản Đồ` Thiếu Lâm *(và khi `dormantSatKhi > 0` ở Phase PvP sau — `1A`)*. |

### 1.1. Bố Cục `5` Phân Khu Sơn Môn & NPC Nòng Cốt
1. **Sơn Môn & Tri Khách Đường** *(An toàn)* — Tiếp đón Tán Tu khảo nghiệm nhập môn và làm thủ tục từ sư hợp pháp.
2. **Đại Hùng Bảo Điện & Diễn Võ Trường** *(An toàn)* — **Phương Trượng Huyền Từ** chủ trì lễ Quy Y / chuyển nhánh 1 chiều (`tuc_gia → xuat_gia`), tảo khóa tụng kinh tăng Phật Pháp, và tỷ thí `1 HP` / `ghost_snapshots`.
3. **Tàng Kinh Các (`2` Tầng: Hạ & Thượng)** *(An toàn)* — **Thủ Tàng Lão Tăng (Tảo Địa Tăng)** đổi Đặc Kỹ `72 Tuyệt Kỹ`; **Tầng Thượng** khóa độc quyền cho `Xuất Gia`.
4. **Đạt Ma Đường · La Hán Đường · Giới Luật Viện** *(An toàn)* — **Huyền Khổ**, **Không Tính / Khổ Tuệ**, **Huyền Tịch** (truy sát Phản Đồ).
5. **La Hán Mộc Nhân Hạng & Thập Bát Đồng Nhân Hạng** *(Đấu trường Khảo Nghiệm, `0` Thể Lực & `0` Hoạt Lực)* — Cửa ải kiểm định chức vị và **rời phái hợp pháp**.

---

## 2. Hợp Đồng `entryTrial` — Gia Nhập Từ `Vô Môn Vô Phái` & Phân Nhánh `Xuất Gia vs Tục Gia`

- **Điều kiện tiên quyết:** `martialSectId === null`, không mang án phản bội Thiếu Lâm chưa chuộc *(đồng bộ `dormantSatKhi === 0` ở Phase PvP sau)*.
- **Chuỗi `3` bước (`0` Thể Lực & `0` Hoạt Lực):**
  1. **Vấn Tâm Trước Sơn Môn:** Lao dịch / thắp hương tại Tri Khách Đường & `3` câu vấn đáp lập tâm.
  2. **Thực Chiến Diễn Võ Trường:** Thắng *Tục Gia Đệ Tử* và *Tăng Nhân La Hán Đường*.
  3. **Lễ Định Hướng (`Xuất Gia` vs `Tục Gia`):** Hiển thị minh bạch 100% Bảng Lợi–Hại → mở khóa miễn phí Tâm Pháp nhập môn **`Thiền Tông Văn Thư` (`thieu_lam_thien_tong_van_thu`)** và mở quyền đổi **`3` Tâm Pháp Nội Công + `10` Bí Kíp Võ Học** tại Tàng Kinh Các bằng Cống Hiến Sơn Môn.
- **Chuyển nhánh:** `tuc_gia → xuat_gia` **1 chiều** bất cứ lúc nào (qua port Rule A13: gọi `purgeActiveConsumableTags(['isAlcohol', 'isMeat'])` dọn buff rượu/mặn và nâng trần `Phật Pháp` lên `100`, mở quyền đổi *Dịch Cân Kinh* tại Tầng Thượng Tàng Kinh Các). Chiều ngược lại bắt buộc thắng **`Thập Bát Đồng Nhân Hạng`** hoàn tục về `Vô Môn Vô Phái`.

---

## 3. Hợp Đồng `signatureMechanic` — `Phật Pháp vs Lệ Khí` & Cán Cân `Xuất Gia vs Tục Gia` (`v3.4`)

### 3.1. Cơ Chế Xương Sống: `Phật Pháp vs Lệ Khí` *(Luật Tảo Địa Tăng — `thieuLamModule.ts`)*
- Mỗi **Thiên Phú Tâm Pháp Thiếu Lâm** đang tự kích hoạt từ `4` Tâm Pháp Nội Công (`SHAOLIN_V3_PASSIVE_LE_KHI_WEIGHTS`, tổng `9` thiên phú) đóng góp trọng lượng `leKhiWeight ∈ {1, 2, 3}` (Thiên Phú Giang Hồ/Võ Đang có `leKhiWeight = 0`):
  $$\text{phatPhapMargin} = \text{effectivePhatPhap} - (\text{activeLeKhiWeight} \times 15)$$
- **`>= +20` (`Xuất Gia`, `satKhi === 0`, không chịu phạt Giới Luật):** Bật **`Phật Quang Hộ Thể`** qua `evaluateShaolinPhatPhapGauge` (`-6%..12%` sát thương nhận tỉ lệ theo phần dư margin).
- **`0 .. +19` (hoặc `>= 0` ở `Tục Gia`):** Trạng thái `Điều Hòa` bình ổn.
- **`< 0` (`Lệ Khí Phản Phệ / Võ Chướng`):** Tắt Phật Quang; mỗi lần thi triển võ học chiến đấu rút `3% + 1.5% × số bậc vượt` (tối đa `12%`) HP hiện tại (**sàn cứng `1 HP`**) và giảm `25%–40%` hiệu lực hồi phục (`healingEffectivenessMultiplier ∈ [0.60, 0.75]`).

### 3.2. Cán Cân Lợi – Hại Đối Xứng: `Xuất Gia` vs `Tục Gia` (`v3.4`)

| Tiêu chí | **`Xuất Gia`** *(Nội Viện)* | **`Tục Gia`** *(Ngoại Viện Hộ Pháp)* |
|---|---|---|
| **Lợi #1 — Tàng Kinh Các** | Độc quyền đổi **`Dịch Cân Kinh` (`thieu_lam_dich_can_kinh`, `requiredBranch: 'xuat_gia'`, `1,400` Cống Hiến — `T5` Cương, `0` `EXCHANGE_PIANXIANG`)** tại Tầng Thượng Tàng Kinh Các. | Vẫn đổi đủ `3` Tâm Pháp Nội Công còn lại (*Thiền Tông Văn Thư*, *Kim Chung Tráo*, *Thiếu Lâm Cửu Dương Công*) & toàn bộ **`10` Bí Kíp Võ Học** (Đao / Quyền / Côn / Thân Pháp). |
| **Lợi #2 — Trần `Phật Pháp` & Buff** | **`phatPhapCap = 100`:** Gánh an toàn nhiều Thiên Phú Lệ Khí cao và kích hoạt **`Phật Quang Hộ Thể`** (`-6%..12%` sát thương nhận). | **`phatPhapCap = 45`**, **`0` `Từ Bi Giới`** (không bị trừ `-15%` ST Bạo); tự do dùng **Mỹ Tửu** (*Rượu Hầu Nhi* `+10%` Tốc Đánh, rượu tăng Chu Thiên) & **Món Mặn (`isMeat`)**. |
| **Hại — Kỷ luật & Rời Phái** | **CHỈ CẤM uống/ăn vật phẩm gắn nhãn `isAlcohol` & `isMeat`** (`blocksAlcoholConsumables: true, blocksMeatConsumables: true` — **VẪN luyện `Tửu Nghệ 0..200`, nấu & ăn *Dược Thiện Chay* để hồi `Tâm Trạng 1.20×` bình thường!**); dính `Từ Bi Giới` (`-15%` ST Bạo); rời sạch phải thắng **`Thập Bát Đồng Nhân Hạng`**. | **CẤM đổi `Dịch Cân Kinh`** tại Tàng Kinh Các Tầng Thượng; không kích hoạt được *Phật Quang Hộ Thể*; rời sạch qua `La Hán Mộc Nhân Hạng`. *(Luyện đủ `6` Lục Nghệ & Hộ Tiêu PvE bình thường; khóa cờ PK/Sát Khí thuộc Phase PvP Dormant `1A`.)* |

---

## 4. Hợp Đồng `Tàng Kinh Các Thiếu Lâm` — `4` Tâm Pháp Nội Công + `10` Bí Kíp Võ Học (`v3.4`)

> **Luật `v3.4` (`0` Sect-Lock · `0` `EXCHANGE_PIANXIANG` · `0` `Shared Passive Pool` rời · 2 Ô `[1] Auto + [3] Thân Pháp`):** Mọi quyển đã đổi và học trong Tàng Kinh Các **không bao giờ bị khóa hay xóa khi rời/phản phái**; chỉ `Tán Công` (`80%` hoàn `Tâm Đắc + Võ Học`) mới quên quyển. Các chiêu Thiếu Lâm không có `[Q]` Parry nội tại (`Kim Chung Tráo` là khiên Ward + phản đòn + nổ AoE khi vỡ Ward).

### 4.1. `4` Tâm Pháp Nội Công (`manualCategory: 'heart_method'` — Lắp `1 Chủ + 1..3 Phụ`, `0` Chiêu Chủ Động)

| `scrollId` | Tên Tiếng Việt | Bậc · Hệ | Yêu Cầu Đổi | Thiên Phú Tự Kích `100%` & Trọng Lượng `Lệ Khí` (`SHAOLIN_V3_PASSIVE_LE_KHI_WEIGHTS`) |
|---|---|---|---|---|
| `thieu_lam_thien_tong_van_thu` *(alias: `thieu_lam_la_han_phuc_ma_cong`)* | **Thiền Tông Văn Thư** | `T2` Cương | Bậc `0` · `0` CH | `passive_tl_thien_tam_khi_lieu` (`1`): nhịp `2s` hồi `1.5%` HP đã mất, `[Auto]` hồi `1.5% HP + 2% MP` (ICD `1.2s`). `passive_tl_la_han_dinh_than` (`1`): `[Auto]` cộng *Thiền Định* `4s` tối đa `5×` (`+2%` Tốc Đánh & `-2%` thương nhận/tầng). |
| `thieu_lam_kim_chung_trao` | **Kim Chung Tráo** | `T3` Cương | Bậc `1` · `300` CH | `passive_tl_hoanh_luyen_kim_chung` (`1`): vào trận tạo Ward `15% MaxHP` (tái tạo `10s` không trúng đòn / `14s` CD), còn Ward `+12%` Ngoại Công. `passive_tl_kim_cang_no_muc` (`2`): phản `15%` đòn trực tiếp; **chỉ khi vỡ Ward** nổ sóng AoE theo `genGu` + khựng (ICD `6s`, KHÔNG phải `[Q]`). |
| `thieu_lam_cuu_duong_cong` | **Thiếu Lâm Cửu Dương Công** | `T4` Dương | Bậc `2` · `750` CH | `passive_tl_thanh_phong_phat_son` (`1`): `-18%` Âm/Độc (kể cả sương/vùng độc), `-8%` toàn thương, trúng đòn hồi `4% MaxMP` (ICD `1.2s`). `passive_tl_lang_gia_cuu_duong` (`2`): `MP >= 50%` → `+14%` Dương/Cương & `+10%` Tốc Đánh; `< 35% HP` hồi `18% MaxHP` + giải chậm/độc (`22s` CD). |
| `thieu_lam_dich_can_kinh` | **Dịch Cân Kinh** | `T5` Cương | Bậc `3` · `1,400` CH *(`Xuất Gia`)* | `passive_tl_dich_can_tay_tuy` (`2`): nhịp `2s` hồi `3% HP & 3% MP`, `-20%` MP `[Auto]`, miễn chậm/vỡ giáp/độc. `passive_tl_ban_nhuoc_pha_chuong` (`3`): `[Auto]` trừ `4%` phòng thủ `×3`, `+8%`/debuff riêng biệt (tối đa `+24%`) + `+12%` Xuyên Giáp. `passive_tl_tay_tuy_bat_hoai` (`2`, **`MainOnly`**): `[Auto]` lan `30%` Phật Quang AoE + `+12%` Nội Phòng (`0` `EXCHANGE_PIANXIANG`). |

### 4.2. `10` Bí Kíp Võ Học (`manualCategory: 'martial_skill'` — `0` Chu Thiên, Lắp `[1] Auto` hoặc `[Space]` Thân Pháp — `v34ThieuLamSkillSpecs.ts`)

| Nhánh Vũ Khí | Khóa Vũ Khí | `Võ` (Bậc `0` · `80` CH) | `Tuyệt` (Bậc `1` · `260` CH) | `Trấn` (Bậc `3` · `1,100` CH) |
|---|---|---|---|---|
| **Đao Pháp** | `dao` | `bk_tl_phuc_ma_dao` *(Phục Ma Đao Pháp: `145°` `10%` Xuyên Giáp, `-25%` hồi máu `4s`)* | `bk_tl_thien_truc_tuyet_dao` *(Thiên Trúc Tuyệt Đao: chém `75%` + sóng Trăng Vàng `35%` xuyên `3` địch `320px`)* | `bk_tl_tam_gioi_quy_thien` *(Tam Giới Quy Thiền: quạt `3` sóng lửa `40°`, `18%` Xuyên Giáp, `3` tầng nổ AoE + giải `1` buff)* |
| **Quyền Chưởng** | `quyen` | `bk_tl_la_han_quyen` *(La Hán Phục Hổ Quyền: `+35%` Phá Thế, tích *Phục Hổ* `+3%` Liên Kích `×3`)* | `bk_tl_dai_luc_kim_cang_chuong` *(Đại Lực Kim Cang Chưởng: nón `160px`, `14%` Xuyên Giáp, `-15%` Tốc Đánh, `2.5%` Ward max `12%`)* | `bk_tl_ban_nhuoc_chuong` *(La Hán Bàn Nhược Chưởng: Nội Công giáng `190px/115px`, `20%` Xuyên Giáp, `+20%` khi đánh `1` Boss, `0` hút)* |
| **Côn Trượng** | `con` | `bk_tl_vi_da_con` *(Vi Đà Tảo Đường Côn: `145°` `12%` Xuyên Giáp, trừ `-4%` Thủ `×4`)* | `bk_tl_phong_ma_truong` *(Phong Ma Toàn Trượng: xoáy `360°`, đẩy lùi `20px` quái thường, `-15%` thương địch)* | `bk_tl_phuc_ma_thap_bat_con` *(Phục Ma Thập Bát Côn: xoáy đa đòn **phá đạn thù `0.35s`**, `20%` Xuyên Giáp, Phá Thế mạnh)* |
| **Thân Pháp (`[Space]`)** | `any` | — | `bk_tl_nhat_vi_do_giang` *(Nhất Vĩ Độ Giang — `220` CH: `1` lần, `6s` CD, `14 MP`, nhảy đáp `96px` AoE + khựng `0.25s` + `8% MaxHP` Ngoại Thuẫn `3s`)* | — |

---

## 5. Chức Vị, Rời Phái & Hợp Đồng Save `v3` (`Rule A13`)

- **Chức vị:** `Xuất Gia` (*Sa Di → Tăng Nhân La Hán → Tăng Lục Đạt Ma → Thủ Tọa Đường*, đọc đúng sàn `RANK_FLOOR_PHAT_PHAP[rankId]`) vs `Tục Gia` (*Ký Danh → Võ Sĩ → Hộ Pháp → Đại Hộ Pháp Ngoại Viện*).
- **Rời phái:** Hợp pháp (*Thập Bát Đồng Nhân Hạng* / *La Hán Mộc Nhân Hạng*) vs **Phản Phái** — theo `v3.4` **`0` sect-lock trên Tâm Pháp & Bí Kíp đã học** (người chơi giữ nguyên toàn bộ sách đã sở hữu; chỉ `Tán Công` mới xóa và hoàn `80%` `Tâm Đắc + Võ Học`).
- **Slice Save (`validatePersistedState` trong `src/core/sect/modules/thieu-lam/` — KHÔNG trùng lặp `unlockedMasteryFlags` với `progression.scrollGraphsById`):**
```typescript
export interface ThieuLamPersistedState {
  readonly sectNatures: readonly ['gang', 'yang'];
  readonly branch: 'xuat_gia' | 'tuc_gia';
  readonly phatPhapPoints: number;           // xuat_gia <= 100 | tuc_gia <= 45
  readonly lastWeeklyChoreBucket: number;    // utcWeekBucket(wallNowMs)
  readonly lawfulExitCleared: boolean;
}
```
- **Ranh giới Rule A13:** Core chỉ gọi qua `MartialSectKit` (`0` nhánh `if (sectId === 'thieu_lam')`).
