# 09 — Cây Nút DAG `146` Nút, Tán Công 80%, Quán Thông, Áo Nghĩa & `6` Xuất Thân (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat (Wave 38)` | **Tham chiếu code:** `src/core/xinfa/`, `src/data/xinfa/`, `src/data/character/originsCatalog.ts`, `src/core/character/CharacterCreationSystem.ts`, `src/data/shops/starterMerchantCatalog.ts` | **Liên chương:** [05 — `16` Tâm Pháp DAG `v3.3`](./05-cultivation-realms-heart-methods.md), [08 — Võ Kỹ Sống & Khóa Thực Chiến](./08-martial-arts-combat-heart-methods.md), [08A — Port *Giang Hồ Truyện 1*](./08a-jianghu1-xinfa-skills-complete-port.md), [08B — Bách Khoa Kim Dung](./08b-kim-dung-complete-martial-arts-compendium.md), [10 — Chỉ Số 7 Tầng & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ](./14-professions-production-market.md), [19 — Dưỡng Thành](./19-duong-thanh-tale-of-wuxia.md).

---

## 1. Cây Nút DAG Đa Cấp (`16` Quyển · `146` Nút) & Luật Tán Công Hoàn `80%`

1. **Cấu trúc Nút Trên Mỗi Cây DAG Tâm Pháp (`v3.3` Wave 36 — 5 Cảnh Giới Tâm Pháp, Đếm Giờ Lĩnh Ngộ, `Lv 5 = ×2`):**
   - Toàn bộ **`16` Tâm Pháp Live** (`1` Tân Thủ duy nhất **`Cơ Bản Nội Công` (`co_ban_noi_cong`)** + `10` Thiếu Lâm/Võ Đang + `5` Giang Hồ Tán Tu `giang_ho_*`, mỗi quyển có bìa Ông Đồ riêng) gồm **`146` nút DAG = `111` nút nâng `Lv 1..5` + `35` nút `Thiên Phú Tâm Pháp` (`type = 3`, `Lv 1`)**, chạy **100% đếm giờ lĩnh ngộ thời gian thực** (Ngộ Tính tăng tốc & mở ô song song thứ 2 ở `>= 80`):
     - **Nút Gốc (`isRoot: true`, `Lv 1..5`):** Cấp độ của Nút Gốc chính là **Cảnh Giới Tâm Pháp**: `1 Sơ Khuy Môn Kính (1.00×) → 2 Đăng Đường Nhập Thất (1.25×) → 3 Lô Hỏa Thuần Thanh (1.50×) → 4 Đăng Phong Tạo Cực (1.75×) → 5 Đạo (2.00×)`. Vừa nhân tốc độ `+chuThienPerSec` theo vai trò (**Ô Chủ `100%` / Ô Phụ `33.3%` / Đã học chưa đeo `10%`**; bắt buộc có Chủ Tâm Pháp để vận công Chu Thiên), vừa làm trần cấp tối đa cho nút con (`node con <= cấp Nút Gốc`).
     - **Nút Chỉ Số Đa Cấp (`Lv 1..5`):** Nhân `1.00× → 2.00×` (`flatStats`, `pctStats`, `pianxiang`; **0 `heartWeiLi`** — đã gỡ bỏ hoàn toàn `Uy Lực Tâm Pháp`), **CHỈ có hiệu lực khi đeo (`Ô Chủ = 100%`, `Ô Phụ = 33.3%`, chưa đeo `0%`)**. Trên UI hiển thị giá trị thực tế qua tooltip di chuột 5 bậc hỏa hầu (không in chuỗi `1.00x..2.00x` trần).
     - **Nút Võ Kỹ (`unlocksSkillId`, `Lv 1..5`):** `Lv 1` học chiêu (`[1..4][Q]`); `Lv 2..5` nâng thẳng sức mạnh chiêu (`1.25× → 2.00×`). Mọi cấp tiêu hao **song quỹ `Tâm Đắc` + `Võ Học` (`combatExp`, `vo-hoc.png`)** kèm đếm giờ.
     - **Nút `Thiên Phú Tâm Pháp` (`35` nút `type = 3`, `unlocksPassiveId`, `Lv 1`):** **TỰ ĐỘNG KÍCH HOẠT `100%` trên CẢ Ô Chủ lẫn Ô Phụ** *(gồm **`Cố Bản`** `+8` HP/tick & **`Bồi Nguyên`** `+5` MP/tick trên `co_ban_noi_cong`; trừ `mainOnly: true` như `EXCHANGE_PIANXIANG`)*, thực thi 60Hz qua `XinfaCombatEffectsV3.ts` + `6 Quán Thông` và hiển thị tại bảng Thiên Phú Hiệp Danh.
2. **Liên kết Điều Kiện Mở Nút với Dưỡng Thành & 6 Lục Nghệ (`showConditionAttriValue`):** Các nút tầng cao / tuyệt học kiểm tra điều kiện Lục Căn hoặc 6 Lục Nghệ tương ứng.
3. **Luật Tán Công Tâm Pháp (`resetScrollGraph` — Cách DUY NHẤT Quên Bí Kíp, Hoàn `80%`):**
   - **0 sect-lock trong `Xinfa`:** Rời/phản phái không bao giờ khóa hay xóa Tâm Pháp đã học — chỉ `Tán Công` (ngoài chiến đấu) mới đặt `nodeLevels` về `0`, gỡ võ kỹ & `Thiên Phú Tâm Pháp` của quyển đó, hủy tiến độ đang học (`100%`), tháo khỏi `XinfaDeck`, và hoàn **`80%`** trên cả **`netPaidInsight`** (không cộng `totalInsightGained`) lẫn **`netPaidCombatExp` (`Võ Học`)**.

---

## 2. Ba Tầng Cộng Hưởng Tâm Pháp (*《下一站江湖Ⅰ》* — Chạy Âm Thầm Trong Toán Lõi & Tooltip)

### 2.1. Tầng 1 — 20 Mốc Thiên Hướng Đơn Hệ (`30 / 70 / 130 / 150`) & 3 Mốc Điều Hòa Cân Bằng
- Tổng điểm từng Thiên Hướng (`Âm, Nhu, Dương, Cương, Độc`) lấy từ **Chủ (`100%` nút DAG) + Phụ (`33.3%` nút DAG) + Điều Khí Bát Mạch (`+8..32`) + Bảo Thạch (`+15..30`)**.

| Thiên Hướng | Mốc `≥ 30` | Mốc `≥ 70` | Mốc `≥ 130` | Mốc `≥ 150` *(Vực Toàn Đội)* |
|---|---|---|---|---|
| **Âm (`yin`)** | **Thực cốt:** `+3%` sát thương | **Âm thực:** `+6%` sát thương | **Chí âm:** `+10%` sát thương | **Âm vực:** Toàn đồng minh **`+15%` sát thương** |
| **Nhu (`rou`)** | **Dĩ nhu:** `-5%` dmg nhận | **Khắc cương:** `-8%` dmg nhận | **Chí nhu:** `-12%` dmg nhận | **Nhu vực:** Toàn đồng minh **`-20%` dmg nhận** |
| **Dương (`yang`)** | **Điều tiết:** Mỗi `2.0s` hồi nhẹ HP & MP | **Hồi sinh:** Mỗi `2.0s` hồi vừa HP & MP | **Chí dương:** Mỗi `2.0s` hồi lớn HP & MP | **Dương vực:** Toàn đồng minh mỗi `2.0s` hồi lớn HP & MP |
| **Cương (`gang`)** | **Tôi lực:** `+10%` tỷ lệ bạo kích | **Cự lực:** `+15%` tỷ lệ bạo kích | **Chí cương:** `+21%` tỷ lệ bạo kích | **Cương vực:** Toàn đồng minh `+21%` & thêm 1 nguồn bạo kích |
| **Độc (`du`)** | **Phụ độc:** Đòn đánh cộng nhẹ dmg Độc | **Độc táng:** Cộng vừa dmg Độc | **Độc vương:** Cộng lớn dmg Độc | **Độc vực:** Đồng minh miễn dịch Độc + cộng lớn dmg Độc; địch xung quanh mất HP mỗi `2.0s` |

- **3 Mốc Điều Hòa Cân Bằng:** **`Càn Khôn`** (`Âm/Dương` `±10%, >=30`, giảm thương Nội `<=25%`), **`Phích Lịch`** (`Cương/Nhu` `±10%, >=30`, tăng thương Ngoại `<=25%`), **`Hỗn Nguyên`** (`5` hệ `>=30, ±10%`, giảm dmg + tăng dmg + hút máu `<=25%`).

### 2.2. Tầng 2 (`6` Quán Thông `GuantongRegistry`) & Tầng 3 (`5` Áo Nghĩa `AoyiRegistry`)
- **`6` Quán Thông:** Khớp `(spellGroupId, mainXinfaGroupId)` tự tiêm thưởng sát thương/bạo/xuyên giáp/`EXCHANGE_PIANXIANG` vào lần xuất chiêu.
- **`5` Áo Nghĩa:** Trang bị đúng bộ `2..4` Tâm Pháp trên khay `1 Chủ + 1..3 Phụ` tự động kích hoạt thưởng bộ & miễn khống chế tương ứng.

---

## 3. Khởi Tạo `6` Xuất Thân (`12` Diện Mạo Cố Định & `6` Chiêu Cơ Bản Tự Lên Cấp) + Bí Kíp Tán Tu Thương Hội (`v3.3` Wave 36)

### 3.1. Sáu (`6`) Xuất Thân Cố Định, Diện Mạo Khóa Cứng & Bộ Khởi Đầu Hậu Thiên (`originsCatalog.ts` + `CharacterCreationSystem.ts`)
- Nền khởi tạo: **Lục Căn `= 0/0/0/0/0/0`** + **`+10` điểm cố định của Xuất Thân**; quay ngầm **`Ngộ Tính + Phúc Duyên = 10`** ngay sau tạo nhân vật (`0` UI tung lại, `0` toast, trần phẳng `200 / 100`); **`Lục Binh = 0`**; **`Ngũ Tính = 0`**.
- **`applyCharacterCreationToSlices` (`v3.3` Wave 36):** Khóa cứng **`1` diện mạo `(outfitId, hairId)` độc nhất theo giới tính** (`12` cặp trên `28` GLB mô-đun — màn Tạo Nhân Vật bỏ bộ chọn tóc/áo), tự động trang bị **vũ khí Hậu Thiên** khớp binh khí (gồm vũ khí 3D `wp_flute.glb` & `wp_dagger.glb`), đặt quyển Tân Thủ duy nhất **`Cơ Bản Nội Công` (`co_ban_noi_cong`, `cbnc_root = 1`)** vào Ô Chủ và trang bị duy nhất **`[1]` chiêu cơ bản độc quyền** tự thăng cấp miễn phí theo số lượt đánh trong giao tranh (`0 / 100 / 300 / 900 / 2700` → **`... Cao Cấp`**), các ô `[2..4][Q]` trống sạch:

| # | Mã Xuất Thân | Tên Tiếng Việt | Lục Căn Cố Định (`+10`) | Thiên Phú Xuất Thân (`passiveModifiers`) | Diện Mạo Cố Định (`Nam` / `Nữ`) | Bộ Khởi Đầu `starterKit` Hậu Thiên (`co_ban_noi_cong` + `[1]` Cơ Bản) |
|---:|---|---|---|---|---|---|
| 1 | `vo_gia` | **Võ Gia Tử Đệ** | `Căn Cốt +4 · Tí Lực +4 · Thân Pháp +2` | `+5%` Sát thương Ngoại Công | M: `ba018` · F: `da001` | **Kiếm** (`chan_vo_co_kiem_t0`) + **`co_ban_noi_cong`** + `[1]` *Kiếm Pháp Cơ Bản → Cao Cấp* (`skill_basic_kiem_phap`) |
| 2 | `thu_sinh` | **Thư Hương Môn Đệ** | `Nội Lực +5 · Cảnh Giác +3 · Thân Pháp +2` | `+8%` tốc độ Chu Thiên | M: `ba010` · F: `db018/h_db016` | **Tiêu Binh** (*Trúc Tiêu Nhập Môn* `starter_hidden_flute_t0`, `wp_flute.glb`) + **`co_ban_noi_cong`** + `[1]` *Tiêu Pháp Cơ Bản → Cao Cấp* (`skill_basic_tieu_phap`) |
| 3 | `thuong_gia` | **Thương Gia Thế Gia** | `Cảnh Giác +3 · Trực Giác +3 · Thân Pháp +2 · Nội Lực +2` | `-10%` giá Thương Hội NPC, `0%` cọc P2P, `+150` Bạc | M: `ba020/h_ba007` · F: `da004` | **Côn** (`thien_co_kim_bong_t0`) + **`co_ban_noi_cong`** + `[1]` *Côn Pháp Cơ Bản → Cao Cấp* (`skill_basic_con_phap`) |
| 4 | `y_gia` | **Thế Gia Y Dược** | `Trực Giác +4 · Cảnh Giác +4 · Nội Lực +2` | `+15%` hồi phục Đan Dược, `+10%` EXP `Y Thuật` | M: `ba001` · F: `db005` | **Song Chủy / Ám Khí** (`starter_dual_dagger_t0`, `wp_dagger.glb`) + **`co_ban_noi_cong`** + `[1]` *Ám Khí Cơ Bản → Cao Cấp* (`skill_basic_am_khi`) |
| 5 | `du_hiep` | **Giang Hồ Du Hiệp** | `Thân Pháp +5 · Tí Lực +3 · Trực Giác +2` | `+6%` Tốc Chạy, `+4%` Né Tránh | M: `default` · F: `da011/h_da002` | **Đao** (`iron_dao_t0`) + **`co_ban_noi_cong`** + `[1]` *Đao Pháp Cơ Bản → Cao Cấp* (`skill_basic_dao_phap`) |
| 6 | `phat_dao_duyen` | **Phật Đạo Hữu Duyên** | `Căn Cốt +4 · Nội Lực +4 · Cảnh Giác +2` | `+10%` Nội Phòng cộng thêm, `-10%` hao Tâm Trạng Dưỡng Thành | M: `bb033` · F: `default` | **Quyền** (`starter_fist_t0`) + **`co_ban_noi_cong`** + `[1]` *Quyền Pháp Cơ Bản → Cao Cấp* (`skill_basic_quyen_phap`) |

- **Bí Kíp Giang Hồ Tán Tu Bậc 2 tại Thương Hội (`starterMerchantCatalog.ts` tab `'manuals'` → `SessionCoordinator.buyFromMerchant`):** Bán `3` quyển Tán Tu bậc 2 kèm bìa Ông Đồ riêng: `shop_scroll_giang_ho_ngu_phong_kiem_quyet` (**`280` Bạc**), `shop_scroll_giang_ho_cuong_phong_dao_phap` (**`320` Bạc**), `shop_scroll_giang_ho_huyen_am_tieu_phap` (**`320` Bạc**). Mua xong lập tức gọi `impartHeartMethodScroll(scrollId)` mở khóa quyển vào `xinfaV3`!

### 3.2. Loại Bỏ Hoàn Toàn Bể Thiên Phú Đột Phá Ngẫu Nhiên
- Xóa sạch cơ chế Đột Phá cho Thiên Phú ngẫu nhiên (`selectedTalentIds = []`). Chuỗi **Thiên Phú** chính thức trên Hiệp Danh gồm: **(1) `1` Thiên Phú Xuất Thân cố định** + **(2) Toàn bộ `Thiên Phú Tâm Pháp` (`35` nút `type = 3`)** đang tự kích hoạt từ các Tâm Pháp đeo trên Ô Chủ & Ô Phụ.
