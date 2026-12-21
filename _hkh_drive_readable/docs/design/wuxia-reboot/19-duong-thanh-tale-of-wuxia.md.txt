# Chương #19 — Hệ Dưỡng Thành (*Tale of Wuxia `2.B`*): Quỹ `Tinh Lực`, Tâm Trạng & Nhàn Du 59 NPC (`v3.1.2`)

- **Phiên bản:** **`v3.1.2 — Vân Tê Đảo Sandbox Wuxia`** (`2026-11-29`)
- **Cơ chế tương tác `2.B` (Thuần *Tale of Wuxia* trên Vân Tê Đảo):** Người chơi chọn bài Dưỡng Thành ngay tại góc tương ứng trên **Vân Tê Đảo** (hoặc Sổ Tổng Quản) -> nhân vật chạy một đoạn animation 3D ngắn `2–3s` (`hero_anim_homestead_life.glb` + VFX/SFX) rồi nhận kết quả Layer-0 / cảm ngộ / kỳ ngộ ngay lập tức (**`0` minigame bấm tay rườm rà**).
- **Tham chiếu code nền:** `src/core/body/`, `src/core/stats/JianghuProfile.ts`, `src/core/npc/NpcInteractionAuthority.ts`
- **Liên chương:** [01 — Ba Quỹ & Save Schema v3](./01-core-loop-time-save.md), [06 — Trần Tầng 0 & Bát Mạch](./06-body-meridians-ngucan.md), [09 — Điều Kiện Mở Nút Bí Kíp](./09-node-tree-hanhdao-talents.md), [10 — Chỉ Số 7 Tầng](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ](./14-professions-production-market.md), [20 — Tiểu Viện Gia Viên 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Triết Lý & Tách Quỹ Tuyệt Đối (`Quỹ 2 — Tinh Lực`)

- **Quỹ tiêu thụ riêng biệt (`Quỹ 2 — Tinh Lực` / `cultivationSpirit`, `poolMax = 240`, hồi `10/giờ`, đầy `24h`):**
  - Tách hoàn toàn khỏi **Quỹ 1 `Hoạt Lực` (`240`)** (Gia Viên & 6 Lục Nghệ) và **Quỹ 3 `Thể Lực` (`480..840`)** (Mở rương Map/Boss/Bí Cảnh).
  - Chuyển đổi chéo qua **Trà Đạo Chuyển Khí**: phí `-20%`, giới hạn **`<= 30%/ngày` cả đầu ra lẫn đầu vào**, không tràn `> 100%` (Ch. #01 §2.2).
  - **Quy tắc WWM bất biến:** Chỉ trừ `Tinh Lực` khi phiên luyện / Nhàn Du trả kết quả (`status === 'awarded'`); luyện nháp không tốn `Tinh Lực`.
- **Dọn trùng lặp (`v3.1.1`):**
  - **KHÔNG đẻ thêm bảng cấp "6 Cơ Bản Công" riêng** và **KHÔNG đặt 6 Lục Nghệ trong Dưỡng Thành** (6 Lục Nghệ đã hợp nhất sạch vào Quỹ `Hoạt Lực` tại Ch. #14 & #20).
  - Dưỡng Thành chỉ gồm **2 nhánh siêu gọn**: **(1) Luyện Công rèn thẳng Tầng 0 Chỉ Số Gốc & 6 Tinh Thông Vũ Khí** và **(2) Nhàn Du kết giao 59 NPC**.

---

## 2. Thanh `Tâm Trạng` (`moodScore: 0..100`) — Quy Tắc Tiêu Hao & Hồi Phục (`v3.1.1`)

> **Chuẩn hóa thuật ngữ (`v3.1.1`):** Dùng duy nhất tên **`Tâm Trạng`** cho hệ Dưỡng Thành (giữ tên **`Hào Khí`** độc quyền cho cơ chế chiến đấu của **Cái Bang**, Ch. `17F`).

- **Hiệu suất luyện Dưỡng Thành theo `Tâm Trạng` (nhân độc lập `×1.10` nếu có Thiên Phú `#18 Căn Cơ Thâm Hậu`):**
  - `85..100` *(Sảng Khoái)*: **`1.20×`** tốc độ tăng chỉ số & xác suất gặp Kỳ Ngộ khi Nhàn Du.
  - `40..84` *(Bình Tĩnh)*: **`1.00×`** chuẩn.
  - `0..39` *(Mệt Mỏi)*: **`0.85×`** hiệu suất.
- **Quy tắc tiêu hao & hồi phục (Tạo vòng nối thật với Quỹ `Hoạt Lực`!):**
  - **Tiêu hao:** Mỗi phiên **Luyện Công** (Nhánh 1) tiêu hao **`-8` `Tâm Trạng`** *(luyện liên tục sẽ tụt từ `100 → 84 → <40`, không thể hưởng `1.20×` miễn phí vĩnh viễn!)*; còn **Nhàn Du** (Nhánh 2) không làm tụt `Tâm Trạng` (trò chuyện/tặng quà hợp ý hồi nhẹ `+3`).
  - **Hồi phục đầu ngày (`moodDayBucket`):** Sang ngày UTC mới, nếu `moodScore < 70` sẽ tự hồi về mốc chuẩn **`70`** *(vẫn cần Gia Viên / 6 Lục Nghệ để đẩy từ `70 → 85..100` chạm vùng `1.20×`!)*.
  - **Hồi phục chủ động từ Quỹ `Hoạt Lực`:** Uống **Mỹ Tửu** (**Tửu Nghệ**), ăn cá suối *(Thiếu Lâm Xuất Gia kiêng rượu & thịt cá)*, nghe/gảy đàn (**Cầm Nghệ**), hoặc chơi cờ (**Kỳ Nghệ**) tại **Vân Tê Đảo 3D** hồi nhanh `Tâm Trạng` lên **`85..100` (`1.20×`)**.

---

## 3. Hai Nhánh Hoạt Động Cốt Lõi Của Hệ Dưỡng Thành (`Quỹ Tinh Lực`)

### 3.1. Nhánh 1 — Luyện Công (Rèn Thẳng Tầng 0 Chỉ Số Gốc & 6 Tinh Thông Vũ Khí)
Thay thế hoàn toàn `NguCanTrainingSystem.ts` cũ bằng 6 bài luyện ngắn cộng **TRỰC TIẾP** vào Tầng 0 (`player.layer0BaseStats` & `player.layer0WeaponMasteries`), **kẹp đúng Trần Con Tầng 0 theo Cảnh Giới** (đồng bộ Ch. #06 & #10, dùng chung hạn mức Tầng 0 với Đan Lục Căn/Mỹ Tửu Gia Viên `permanentFoodStatGained`):
- **Trần Tầng 0 Tứ Duy & Trực/Cảnh (`10` khởi đầu + phần rèn):** `postnatal: 16` | `innate: 32` | `grandmaster: 54` | `great_grandmaster: 80` *(Dormant `95 / 110`)*.
- **Trần `Ngộ Tính`:** `40 / 80 / 140 / 200` | **Trần `6 Tinh Thông Vũ Khí`:** `50 / 100 / 150 / 200` *(Dormant `220 / 250`)*.

| Bài Luyện Công | Chỉ Số *《下一站江湖Ⅰ》* Nhận Trực Tiếp (Tầng 0) | Tác Dụng Trực Tiếp Trong Thực Chiến & Cây Bí Kíp |
|---|---|---|
| **1. Ngạnh Công** | **`Căn Cốt`** & **`Tí Lực`** | Tăng **HPMAX**, **Nội Phòng chung**, **Ngoại Công**; mở điều kiện nút tuyệt học Cương/Thể. |
| **2. Khinh Công** | **`Thân Pháp`** & **`Khinh Công`** | Tăng **Né theo $\log_{1.4}$**, tốc chạy, tầm lướt `[3] E`; mở điều kiện bí kíp Thân Pháp. |
| **3. Nội Công** | **`Nội Lực`** & **`MP nền`** | Tăng **MPMAX**, **Khắc chế Nhu/Dương (`×1.45`)**, **Áp chế Nội Lực** (chống bị ép dmg còn 50%); mở điều kiện bí kíp Nội Công cao cấp. |
| **4. Nhãn / Nhĩ Công** | **`Trực Giác`** & **`Cảnh Giác`** | Cộng trực tiếp vào **Bạo Kích (`0..+25%`)** và **Né Tránh (`0..+25%`)** theo đường cong mượt không vùng chết Ch. #10. |
| **5. Diễn Võ Binh Khí** | **`6 Tinh Thông Vũ Khí`** (`kiem · dao · con · quyen · amkhi · amluat`, `0..200`) | Tăng tối đa **`+20%` Sát thương Ngoại Công** cho vũ khí chuyên luyện (song hành với tăng tự nhiên khi thực chiến). |
| **6. Đọc Sách / Ngộ Đạo** | **`Ngộ Tính`** | Tăng tốc độ **Cảm Ngộ (`×(1 + 0.005 × NgộTính)`)**, giảm giá nút bí kíp (`<=20%`), cộng **Extra Damage** phẳng & mở nút tuyệt học. |

> **Chốt liên kết không thể thay thế:** Không luyện Dưỡng Thành → hụt tới **`80/300` Tứ Duy + `80/300` Trực/Cảnh** (bị Boss áp chế Nội Lực & Nội Phòng mỏng) VÀ **không đủ điều kiện `showConditionAttriValue`** để mở các nút tuyệt học Địa/Thiên Tuyệt trên cây Tâm Pháp (Ch. #09)!

### 3.2. Nhánh 2 — Nhàn Du Giang Hồ (Kết Giao `59` NPC — Mục 3 Trong Menu `[E]`)
- Tiêu `Tinh Lực` đi dạo tại các Thành Trấn, Sơn Môn và dã ngoại để tương tác **`59` NPC** (`NpcInteractionAuthority.ts` — luôn mở không bao giờ bị khóa bởi dịch vụ môn phái!):
  - **Tặng quà từ Quỹ `Hoạt Lực`** (Cá quý, Đan Dược, Mỹ Tửu, Tơ Lụa, Thảo dược hiếm, Nhạc/Kỳ Phổ) để nâng **Hảo Cảm NPC (`affinity: 0..100`)**.
  - Đạt mốc Hảo Cảm mở khóa (**mọi phần thưởng mốc 1 lần đều ghi biên lai vào `duongThanh.claimedAffinityReceiptIds` + `ProgressReceiptLedger` chống nhận trùng khi reload!**):
    1. **Nhiệm vụ phụ độc bản (`UQ` gắn `requiredNpcId / requiredAffinity`)** & giảm giá thương hội bí mật.
    2. **Truyền thụ Tàn Quyển Tâm Pháp / Võ Kỹ / Áo Nghĩa ẩn** không bán ở cửa hàng.
    3. **Mời NPC làm Đồng Hành `Smart Assist AI`** khi đánh Bí Cảnh Co-op 3 người & Tứ Tượng Đại Boss ở chế độ Solo (đồng hành hưởng trọn **Vực toàn đội Mốc `150` Thiên Hướng** của người chơi!).
