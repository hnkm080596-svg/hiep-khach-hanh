# Phụ Lục 15A — Hệ Thống `5` Tầng Nhiệm Vụ Võ Lâm: Chính Tuyến, Phụ Duy Nhất & Kỳ Ngộ Ngẫu Nhiên

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — thay thế hoàn toàn `MQ-01..15` Vô Danh Thôn & `StageSystem`; bổ sung `UQ-*` Phụ Duy Nhất & `RQ-*` Kỳ Ngộ Ngẫu Nhiên)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Liên kết kiến trúc & nội dung:**
  - Hạ tầng `QuestSystem`, `NpcInteractionAuthority`, `ProgressReceiptLedger`, `RecurringSchedule` & Danh Hiệu: [Chương #15](./15-quests-gacha-achievements-audio.md)
  - Quy hoạch `5` Thành Trấn, `10` Dã Ngoại & `4` Tuyến Quan Đạo: [Phụ Lục 02A](./02a-world-towns-routes-topology.md)
  - Dẫn Lộ Phong Ảnh (`Guiding Wind`): [Chương #3](./03-ux-navigation-patrol-telemetry.md)
  - Pool Thiên Phú & Easter Egg `Tư Chất Bình Phàm → Đại Trí Nhược Ngu`: [Chương #9](./09-node-tree-hanhdao-talents.md)
  - Thể Lực `24h` & Luật `0 equipmentRolls`: [Chương #11](./11-enemies-dungeons-drops-stamina.md)
  - Kinh tế `5` Nghề Ngũ Hành & Chợ `10%`: [Chương #14](./14-professions-production-market.md)
  - Hạ tầng VPS Shard & PvP Cướp Tiêu / Truy Nã Mức A: [Chương #16](./16-multiplayer-and-map-studio.md)
  - Bộ `5` Môn Phái Ngũ Hành Kim Dung: [Chương #17](./17-martial-sects-kim-dung.md) ([17B](./17b-sect-01-thieu-lam.md) · [17C](./17c-sect-02-vo-dang.md) · [17D](./17d-sect-03-ngu-doc.md) · [17E](./17e-sect-04-dao-hoa-dao.md) · [17F](./17f-sect-05-cai-bang.md))

---

## 1. Kiến Trúc `5` Tầng Nhiệm Vụ Võ Lâm *(Thay Thế `MQ-01..15` & `StageSystem`)*

Toàn bộ hệ thống nhiệm vụ vận hành theo **luật chung bất biến**: tiêu tốn **`0` Thể Lực** (`ClaimResourcePool`), trả thưởng qua biên lai chống trùng lặp **`ProgressReceiptLedger.ts`**, dẫn đường bằng **Thanh Phong Dẫn Lộ (`Guiding Wind`, không auto-walk)** và **TUYỆT ĐỐI không cấp trang bị hoàn chỉnh (`0 equipmentRolls`, Chương #11)** để bảo vệ Chợ Ký Gửi & Nghề Thiết Tượng.

| Tầng | Mã Nhóm | Bản Chất & Tần Suất | Owner Code Chính (`src/core/quest/`) | Mục Tiêu Thiết Kế |
|---|---|---|---|---|
| **Tầng 1** | **`WQ-01 → WQ-20`** | **Chính Tuyến Võ Lâm** *(4 Hồi theo 4 Đại Cảnh)* | `QuestSystem` + `NpcInteractionAuthority` + `ProgressReceiptLedger` | Dẫn dắt mạch truyện Cao Võ xuyên `5` Thành Trấn; dạy từng hệ thống tự nhiên, **không ép vào Môn Phái**. |
| **Tầng 2** | **`UQ-01 → UQ-10`** | **Nhiệm Vụ Phụ Duy Nhất** *(`1` lần / đời, khám phá 2.5D)* | `QuestSystem` + `ProgressReceiptLedger` | Khai thác NPC ẩn/sự kiện địa phương có **lựa chọn rẽ nhánh giang hồ**, đổi kết cục & Danh Hiệu mà không khóa vĩnh viễn sức mạnh lõi. |
| **Tầng 3** | **`RQ-COM-*` & `RQ-LEG-*`** | **Kỳ Ngộ Ngẫu Nhiên** *(Thường lặp + Truyền Kỳ `1` lần / đời)* | `RandomEncounterDirector` *(mới)* + `ProgressReceiptLedger` | Tạo chất **giang hồ phiêu lưu bất ngờ** ngoài Dã Ngoại/Quan Đạo/làm Nghề, có **anti-exploit** & **Pity ngầm**. |
| **Tầng 4** | **`SQ-SECT-*` & `PQ-*`** | **Môn Phái (`17B–17F`) & `5` Nghề Ngũ Hành** | `MartialSectRegistry` + `WuXingProfessionSystem` | Khảo nghiệm nhập môn / thăng bậc / rời hợp pháp / tẩy oan Phản Phái và chuỗi thăng cấp `5` Nghề (nuôi `Bách Nghệ`). |
| **Tầng 5** | **`DQ-*` & `WK-*`** | **Ủy Thác Lặp Ngày / Tuần Theo Phe** | `RecurringSchedule.ts` (`UTC+0`) | Nhịp chơi hàng ngày/tuần giữ sinh khí Shard & phân hóa phe Chính/Trung (Hộ Tiêu, Truy Nã) vs Tà Phái (Ngũ Độc). |

---

## 2. Tầng 1 — Chính Tuyến Võ Lâm (`WQ-01 → WQ-20`, `4` Hồi Theo `4` Đại Cảnh)

### Hồi I — Giang Hồ Khởi Bộ (`WQ-01 → WQ-08` · Hậu Thiên `×1` · Gia Hưng → Lạc Dương)
- **`WQ-01` Tỉnh Mộng Giang Nam:** Khởi đầu ở **Gia Hưng Trấn** với trạng thái `Vô Môn Vô Phái`, tự chạm mở Dịch Trạm đầu tiên **`relay_town_gia_hung`** và thử theo dõi **Thanh Phong Dẫn Lộ (`Guiding Wind`)**.
- **`WQ-02` Võ Học Tán Tu:** Nhận Tâm Pháp Tu Luyện & Hộp Tâm Pháp Chiến Đấu Tán Tu, ra *Trúc Lâm Giang Nam* thực chiến 2.5D, mở **Cây Nút** và lắp Bị Động vào `4` ô đầu tiên.
- **`WQ-03` Ngũ Hành Bách Nghệ:** Giao lưu với `5` Sư phụ Nghề tại Gia Hưng, hoàn thành `1` mẻ chế tác thử (`0` Thể Lực) và chọn **Ô 3 — Tâm Pháp Nghề đầu tiên**.
- **`WQ-04` Lò Rèn & Bạc Bạc Giang Hồ:** Tự rèn hoặc mua trang bị đầu tiên tại Lò Rèn / Thương Hội + thực hành **Khảm Bảo Thạch** (Chương #12) *(nhiệm vụ chỉ thưởng Ngân Lượng + Phôi rèn, không tặng sẵn trang bị)*.
- **`WQ-05` Tinh Anh Khe Đá:** Hạ Tinh Anh tại *Khe Đá Vô Danh*, lần đầu dùng **Thể Lực (`24h`)** mở rương `PendingBattleRewardOffer`, mở khóa **Minigame Ngũ Căn** & Luyện Thể 4 Chương.
- **`WQ-06` Bắc Thượng Lạc Dương:** Tự đi bộ hộ tống đoàn tiêu tập sự (`0` PvP) xuyên **Quan Đạo Sơ Cấp**, chạm mở **`relay_town_lac_duong`**.
- **`WQ-07` Ngũ Phái Tranh Hùng:** Nghe tin về **`5` Môn Phái Ngũ Hành** (`Thiếu Lâm · Võ Đang · Ngũ Độc · Đào Hoa Đảo · Cái Bang`) — mở khóa toàn bộ `5` chuỗi khảo nghiệm nhập môn tại Sơn Môn tương ứng *(**KHÔNG bắt buộc vào phái**, người chơi vẫn tiếp tục tuyến Tán Tu tự do nếu muốn)*.
- **`WQ-08` Phá Cảnh Tiên Thiên:** Tích đủ `totalInsightGained`, bước vào **Lôi Đài Phá Cảnh 2.5D `3` pha** (giới thiệu cơ chế **Vô Trang Bị**), chọn **Thiên Phú #2** và nhận **Phôi Thần Binh Giai đoạn 1–2**.

### Hồi II — Trung Nguyên Phong Vân (`WQ-09 → WQ-12` · Tiên Thiên `×10` · Lạc Dương → Tô Châu)
- **`WQ-09` Dấu Vết Trên Quan Đạo:** Điều tra vụ mất tiêu vùng Trung Nguyên, làm quen **Nha Môn Sổ Truy Nã** và cách vận hành **Chợ Ký Gửi (`10%` thuế)** ở Lạc Dương Thành.
- **`WQ-10` Kỳ Kinh Thông Mạch:** Mở khóa **Kỳ Kinh Bát Mạch & nút bật/tắt `Quán Thể` chủ động** (Chương #6), lần đầu vào **Tàng Kinh Các / Võ Lâm Lôi Đài Tuần**.
- **`WQ-11` Xuôi Dòng Giang Nam:** Di chuyển xuyên **Quan Đạo Trung Cấp** tới **Tô Châu Thành** (`relay_town_to_chau`), chứng kiến thực địa cảnh báo **PvP Cướp Tiêu (`3s` tụ khí báo hiệu) & Sát Khí tên Đỏ**.
- **`WQ-12` Phá Cảnh Tông Sư:** Vượt Lôi Đài Tông Sư, nhận **Thiên Phú #3** và nâng **Đúc Thần Binh Giai đoạn 3** (hộ chủ đi theo bản đồ 2.5D + cứu tử `Lethal Guard`).

### Hồi III — Giang Nam Huyết Vũ (`WQ-13 → WQ-16` · Tông Sư `×100` · Tô Châu ↔ Tương Dương)
- **`WQ-13` Mạng Lưới Ám Lưu:** Phối hợp **Co-op Bí Cảnh 3 người** giải mã âm mưu kích động xung đột Chính – Tà trên tuyến Giang Nam ↔ Kinh Sở.
- **`WQ-14` Bách Luyện Thành Bộ:** Tự ghép/mua đủ hiệu ứng **Bộ Trang Bị `[2/4/6]` tách Bậc** (Chương #12), tinh luyện tại Tương Dương Thành.
- **`WQ-15` Minh Ký Khắc Hồn:** Sưu tập thành tựu & theo dõi **Mệnh Văn ("Nhất Sinh Nhất Tự")** tại Chương #13, lần đầu đối mặt bóng dáng **Tứ Tượng Đại Boss** ở *Vách Đá Hắc Sơn*.
- **`WQ-16` Phá Cảnh Đại Tông Sư:** Đột phá cảnh giới trần Đợt 1 (`golden_core`), nhận **Thiên Phú #4** và nâng **Thần Binh Tuyệt Thế Giai đoạn 4**.

### Hồi IV — Biên Ải Tông Sư (`WQ-17 → WQ-20` · Đại Tông Sư `×1,000` · Tương Dương ↔ Hắc Thủy Biên Trấn)
- **`WQ-17` Hiểm Địa Tây Nam:** Đi xuyên **Quan Đạo Hiểm Địa**, tiếp cận **Hắc Thủy Biên Trấn** (`relay_town_hac_thuy`) — vùng giao tranh Hắc–Bạch và tranh đoạt **Mỏ Hiếm `Shared`** trên Shard VPS.
- **`WQ-18` Chân Tướng Huyết Án:** Thâm nhập vòng xoáy giữa Ngũ Độc / Chính Đạo tại *Rừng Chướng Biên Ải*, phá giải mắt xích buôn lậu bảo vật ngoại vực.
- **`WQ-19` Tứ Tượng Tụ Đỉnh:** Tổ đội khiêu chiến toàn bộ **Tứ Tượng Đại Boss** (*Bạch Hổ · Chu Tước · Huyền Vũ · Thanh Long*).
- **`WQ-20` Dư Âm Võ Tông:** Khép lại cao trào Đợt 1 với **Danh Hiệu huyền thoại**, **Lệnh Bài Ngoại Trang** & manh mối dẫn sang bậc **Võ Tông (`nascent_soul`)** ở các bản mở rộng sau.

---

## 3. Tầng 2 — Nhiệm Vụ Phụ Duy Nhất (`UQ-01 → UQ-10` — Hoàn Thành Đúng `1` Lần / Đời)

### 3.1. Bộ Luật Nhiệm Vụ Phụ Duy Nhất (`One-Time Unique Side Quests`)
1. **Không hiện tràn lan trên bảng nhiệm vụ chính:** Phải trực tiếp **trò chuyện với NPC ẩn / nhặt vật chứng trên bản đồ 2.5D** mới mở khóa tuyến nhiệm vụ.
2. **Mỗi nhân vật chỉ làm ĐÚNG `1` LẦN duy nhất:** Biên lai hoàn thành lưu vĩnh viễn trong **`ProgressReceiptLedger.ts`**.
3. **Lựa chọn Rẽ Nhánh Giang Hồ có trọng lượng:** Nhiều nhiệm vụ cho phép chọn xử lý theo lối *Hiệp Nghĩa* hoặc *Thực Dụng / Bị Lỡ*, thay đổi **Danh Hiệu**, thái độ một số NPC phụ và câu chuyện **Minh Ký** *(nhưng tuyệt đối không khóa vĩnh viễn chỉ số/slot cốt lõi để tránh người chơi hối hận)*.
4. **`0 equipmentRolls`:** Thưởng **Ngân Lượng, `insightCurrent`, Phôi rèn, Bản Vẽ Bộ, Ngọc Khảm, Lệnh Bài Ngoại Trang hoặc Bị Động Giang Hồ độc đáo**.

### 3.2. Danh Sách `10` Nhiệm Vụ Phụ Duy Nhất (`2` Cái / Thành Trấn)

| Thành Trấn | Mã & Tên Nhiệm Vụ | Cách Phát Hiện & Rẽ Nhánh Lựa Chọn | Phần Thưởng Sạch (`1` Lần) |
|---|---|---|---|
| **Gia Hưng** | **`UQ-01` Thanh Kiếm Gãy Dưới Cầu Đá** | Nhặt *Chuôi Kiếm Rỉ* tại ven sông Gia Hưng, tìm hiểu ân oán hai võ quán. **Rẽ nhánh:** *Hòa giải trả kiếm* hay *Thay chủ cũ tỷ thí đòi danh*. | *Đầu Bút Minh Ký*, Bản Vẽ Bộ Hậu Thiên, Ngân Lượng + **Danh Hiệu riêng theo nhánh**. |
| **Gia Hưng** | **`UQ-02` Bức Thư Bỏ Quên Ở Dịch Trạm** | Nói chuyện với *Lão Phu Trạm* sau `WQ-06`; chọn *Giao thư thẳng tay* hoặc *Đọc lén kiểm tra mật tín*. | `insightCurrent`, Thảo dược Nghề Thủy & **Lệnh Bài Ngoại Trang**. |
| **Lạc Dương** | **`UQ-03` Người Thợ Rèn Mất Ngủ** | Nói chuyện cạnh *Đại Lò Rèn* ban đêm/sau giờ nghỉ; giúp tìm lại bí kíp tôi thép bị trộm ở *Chân Núi Tung Sơn*. | **Phôi Rèn Hiếm**, Ngọc Khảm Trợ Rèn & Công thức phụ Nghề Kim. |
| **Lạc Dương** | **`UQ-04` Vụ Án Tiêu Cục Thất Lạc** | Nhặt *Lệnh Bài Tiêu Cục Nứt* ở *Bãi Đá Hoàng Hà*; truy ra nội gián. **Rẽ nhánh:** *Giao Nha Môn lấy thưởng* vs *Tha cho kẻ hoàn lương*. | Ngân Lượng, Danh Vọng Săn Truy Nã & **Danh Hiệu**. |
| **Tô Châu** | **`UQ-05` Bức Tranh Thủy Mặc Bị Xé** | Tìm `3` mảnh tranh quanh *Ven Hồ Thái Hồ* về câu chuyện Đông Tà; kiểm chứng trí nhớ địa danh Tô Châu. | `insightCurrent`, **Lệnh Bài Ngoại Trang** & Đá Khảm cấp Tông Sư. |
| **Tô Châu** | **`UQ-06` Chén Rượu Cũ Ở Tửu Lâu** | Gặp *Lão Tửu Quỷ* tại Tửu Quán Tô Châu khi đang có buff Mỹ Tửu Nghề Hỏa; thi tửu lượng & hộ tống ông về bến đò. | Nguyên liệu Nghề Hỏa hiếm, `professionExp` & **Bị Động Giang Hồ (*Túy Lý Đả Điên*)**. |
| **Tương Dương** | **`UQ-07` Di Vật Đội Quân Thủ Thành** | Khám phá bia đá cổ gần *Bờ Sông Hán Thủy*, thu hồi tín vật thất lạc cho hậu nhân nghĩa sĩ. | Bản Vẽ Bộ Tông Sư, **Phôi Thần Binh** & *Mảnh Minh Ký* đặc biệt. |
| **Tương Dương** | **`UQ-08` Lời Thách Đấu Không Tên** | Khiêu chiến *Kiếm Khách Độc Hành* tại *Vách Đá Hắc Sơn* trong trận 1v1 sàn `1 HP` công bằng. | `combatExp`, **Bị Động Giang Hồ (*Độc Hành Kình*)** & **Danh Hiệu**. |
| **Hắc Thủy** | **`UQ-09` Kẻ Đào Tẩu Khỏi Độc Quật** | Phát hiện người bị trúng độc ẩn trong *Rừng Chướng Biên Ải*. **Rẽ nhánh:** *Cứu bằng thuốc giải* vs *Tịch thu cổ vật giao Quật*. | Đá Khảm cấp Đại Tông Sư, Thảo dược hiếm & **Danh Hiệu theo nhánh**. |
| **Hắc Thủy** | **`UQ-10` Bản Đồ Khoáng Mạch Cổ** | Giải `3` ký hiệu thợ mỏ ở *Thung Lũng Cổ Khoáng* để mở hầm sập ẩn. | **Phôi Thần Binh cao cấp**, Bảo Thạch hiếm & **Lệnh Bài Ngoại Trang**. |

---

## 4. Tầng 3 — Nhiệm Vụ Kỳ Ngộ Ngẫu Nhiên (`RQ-*` — Random Jianghu Encounters)

### 4.1. Luật Kích Hoạt & Chống Khai Thác (`Anti-Exploit`)
- **Điều kiện kích hoạt tự nhiên (chạy theo hoạt động Online thật):** Chỉ phát sinh xác suất khi người chơi đang **khám phá Dã Ngoại / Quan Đạo**, **thu hoạch / chế tác 5 Nghề Ngũ Hành**, hoặc **ngay sau khi hạ gục nhóm quái / vừa thoát chết với lượng HP thấp**.
- **Chặn farm bằng spam chuyển map (`zoneTransitionCooldown`):** Chuyển cổng zone liên tục KHÔNG tăng tỷ lệ quay Kỳ Ngộ; mỗi tài khoản có **`cooldown` chuyển vùng** cho check Kỳ Ngộ.
- **Giới hạn & Bảo hiểm (`Pity`):**
  - **Kỳ Ngộ Thường (`RQ-COM-*`):** Tối đa **`2` lần / ngày (`utcDayBucket`)** trên mỗi nhân vật để giữ giá trị bất ngờ.
  - **Kỳ Ngộ Truyền Kỳ (`RQ-LEG-*`):** Thời gian chờ riêng giữa các lần gặp + có **thanh `Pity` ngầm** tích lũy dần qua chuỗi ngày chơi Online để người chơi chăm chỉ chắc chắn có cơ hội gặp Truyền Kỳ.
  - **Không bao giờ mất vĩnh viễn (`Zero Softlock`):** Mỗi Kỳ Ngộ ven đường có hạn phiên (`15–30 phút`); nếu người chơi **bận bỏ qua hoặc đánh thua**, sự kiện chỉ **tan biến và trả lại vào bể ngẫu nhiên** để gặp lại vào dịp khác (trừ khi đã **hoàn thành** Truyền Kỳ).

### 4.2. Hai Bể Kỳ Ngộ Chính Thức

#### Bể 1 — Kỳ Ngộ Thường (`RQ-COM-01..05` — Lặp Nhiều Biến Thể)
| Mã | Tên Kỳ Ngộ Thường | Tình Huống Kích Hoạt 2.5D | Thưởng & Giá Trị |
|---|---|---|---|
| `RQ-COM-01` | **Lão Khất Cái Thử `3` Chiêu** | Trên Quan Đạo/Dã Ngoại: trụ đòn hoặc né `3` chiêu của Lão Khất Cái trong `20s`. | `combatExp`, `insightCurrent` & chút **Thức Ăn / Mỹ Tửu**. |
| `RQ-COM-02` | **Thương Khách Gặp Cướp Ven Đường** | Giải vây xe hàng NPC bị bầy sơn tặc vây đánh đột ngột trong `45s`. | **Ngân Lượng**, vật tư Nghề Thổ & Danh Vọng. |
| `RQ-COM-03` | **Rương Cơ Quan Cổ Thụ / Hầm Mỏ** | Xuất hiện ngay khi đang đốn gỗ (Mộc) hoặc đào quặng (Kim): giải nhanh minigame / mở rương khóa cổ. | Nguyên liệu hiếm cùng bậc khu vực & mảnh **Bảo Thạch**. |
| `RQ-COM-04` | **Ván Cờ Tàn Bên Quán Nước** | Bàn cờ bất ngờ bên rìa thành: trả lời đúng nước cờ / đối thoại trí tuệ trong `3` lựa chọn. | `insightCurrent` & mảnh **Bản Vẽ Bộ**. |
| `RQ-COM-05` | **Dị Thú Bị Thương Chở Thảo Dược** | Khi đang đi rừng/hái thuốc: bảo vệ hoặc băng bó cho linh thú hoang trước bầy sói. | Dược liệu Nghề Thủy quý & điểm thân thiện Dã Ngoại. |

#### Bể 2 — Kỳ Ngộ Truyền Kỳ (`RQ-LEG-01..05` — Kích Ngẫu Nhiên, Hoàn Thành ĐÚNG `1` Lần / Đời)
Mọi Kỳ Ngộ Truyền Kỳ đều có biên lai **`1` lần / đời** trong `ProgressReceiptLedger.ts`:

| Mã | Tên Kỳ Ngộ Truyền Kỳ | Điều Kiện Ngẫu Nhiên Đặc Thù | Kết Quả Độc Bản (`0 equipmentRolls`) |
|---|---|---|---|
| `RQ-LEG-01` | **Đại Trí Nhược Ngu** *(Liên kết Chương #9)* | Chỉ phát sinh cho người mang Thiên Phú ẩn **`Tư Chất Bình Phàm`** khi tới ngưỡng đột phá; dẫn dắt vượt **Lôi Đài Phá Cảnh Vô Trang Bị** (Chương #7) để lột xác. | Xác nhận lột xác thành **`Đại Trí Nhược Ngu` (`-75% → +25%` Cảm Ngộ Offline)** + thưởng lớn `insightCurrent` & **Danh Hiệu**. |
| `RQ-LEG-02` | **Dị Nhân Ven Vực** | Phát sinh ngẫu nhiên ở vách đá/dã ngoại cấp Tiên Thiên+ khi HP còn thấp sau giao chiến. | Mở khóa **`1` Hộp Tâm Pháp Chiến Đấu Giang Hồ hiếm** *(nằm ngoài 5 Môn Phái Ngũ Hành)* cho Ô 2. |
| `RQ-LEG-03` | **Bí Tịch Tán Tu Thất Truyền** | Phát sinh khi hạ Tinh Anh / giải Rương Cơ Quan với xác suất Truyền Kỳ. | Mở khóa **`1` Bị Động Giang Hồ độc dị** đưa thẳng vào Bể Bị Động chung (`4 + Cảnh Giới` ô). |
| `RQ-LEG-04` | **Cổ Lò Kiếm Trủng** | Phát sinh ở khu vực khoáng thạch Tông Sư / Đại Tông Sư (`Tương Dương / Hắc Thủy`). | Thưởng **Mảnh Phôi Thần Binh hiếm**, **Bản Vẽ Bộ cao cấp** & **Danh Hiệu ẩn**. |
| `RQ-LEG-05` | **Ẩn Sĩ Đàm Đạo** | Phát sinh cho người chơi hay đi bộ khám phá không dùng Fast Travel / đang là Tán Tu hoặc đa nghề. | Mở khóa **`1` Tâm Pháp Tu Luyện Giang Hồ bậc cao** *(Ô 1 bất biến, bổ sung lựa chọn ngoài 5 Phái)*. |

---

## 5. Tầng 4 (`SQ-SECT-*` · `PQ-*`) & Tầng 5 (`DQ-*` · `WK-*`)

1. **Tầng 4 — Nhiệm Vụ Môn Phái (`SQ-SECT-*`) & `5` Nghề Ngũ Hành (`PQ-KIM..THO`):**
   - **Môn Phái (`5/5` Bộ Ngũ Hành):** Khảo nghiệm nhập môn, thăng bậc chức vị, rời phái hợp pháp (*18 Đồng Nhân Hạng · Thất Tiệt Trận `60s` · Giải Cổ Đan · Cửu Cung Đại Trận · Đả Cẩu Trận*) và chuỗi tẩy oan Phản Phái ([17B](./17b-sect-01-thieu-lam.md)–[17F](./17f-sect-05-cai-bang.md)).
   - **Nghề Ngũ Hành (`5` chuỗi):** Từng nghề (*Thiết Tượng · Lâm Nông · Y Sư · Trù/Tửu Sư · Tiêu Sư*) có chuỗi nhiệm vụ nâng cấp từ thợ mới lên bậc Thầy — **đồng thời trực tiếp đẩy tiến độ `Bách Nghệ Nhập Đạo` cho đệ tử Đào Hoa Đảo (`17E`)**.
2. **Tầng 5 — Ủy Thác Lặp Ngày (`DQ-*`) & Tuần (`WK-*`) Trên `RecurringSchedule.ts` (`UTC+0`):**
   - **Hàng ngày (`utcDayBucket`):** Dọn quái dã ngoại theo vùng, nộp nguyên liệu nghề, săn Tinh Anh (`0` Thể Lực nhận nhiệm vụ; mở rương Tinh Anh dùng Thể Lực bình thường).
   - **Hàng tuần (`utcWeekBucket`):** Nhiệm vụ Sơn Môn đặc thù từng phái (`Tảo Khóa`, `Tuần Sơn`, `Thu Độc`, `Duy Tu Trận Đồ`, `Tình Báo Khất Cái`).
   - **Phân luồng Giang Hồ theo Phe:** **Chính Đạo & Trung Lập** nhận lệnh **Hộ Tiêu & Săn Truy Nã** tại Nha Môn `3` Đại Thành; **Tà Phái (Ngũ Độc)** nhận lệnh **Cướp Tiêu / Trừ Đối Địch** tại *Ngũ Tiên Tổng Đàn* (`17D`).

---

## 6. Hợp Đồng Code, Dọn `NpcInteractionAuthority.ts` & Save Schema (`v100+`)

### 6.1. Checklist Dọn Hardcode Tu Tiên Trên `master` (`NpcInteractionAuthority.ts:20-78`)
1. Xóa trọn **`CANONICAL_NPC_ID_BY_ALIAS`** (`13` alias Vô Danh Thôn cũ), **`HOME_SECT_LIST = ['ngu_uan', 'kiem_tong', 'tran_nhac']`**, `mq_03..12`, `h_04..05`, cờ `flag_thai_huyen_pathway` / `flag_home_sect_*` và toàn bộ chuỗi `MQ-01..15`.
2. Gỡ bỏ hoàn toàn phụ thuộc **`StageSystem` / `completedStageIds`** khỏi `QuestSystem.ts:548` — điều kiện mở nhiệm vụ chỉ đọc từ **Vị trí/Dịch Trạm (`02A`)**, **Cảnh Giới**, **Tiến độ Nghề**, **`MartialSectId`** và **`ProgressReceiptLedger`**.

### 6.2. Hợp Đồng Kiểu Dữ Liệu & Chống Khai Thác (`Save v100+` · `public._check_save_payload`)
```typescript
export type WuxiaQuestTier =
  | 'main_story'          // WQ-01..20
  | 'unique_side'         // UQ-01..10 (1 lan / doi qua ProgressReceiptLedger)
  | 'random_common'       // RQ-COM-* (max 2 / utcDayBucket)
  | 'random_legendary'    // RQ-LEG-* (pity + 1 lan / doi khi hoan thanh)
  | 'sect_story'          // SQ-SECT-* (17B-17F)
  | 'profession_mastery'  // PQ-* (5 Nghe Ngu Hanh)
  | 'recurring_daily'     // DQ-* (utcDayBucket)
  | 'recurring_weekly';   // WK-* (utcWeekBucket)

export interface RandomEncounterPersistedState {
  readonly commonDayBucket: number;            // utcDayBucket theo UTC+0
  readonly commonClaimedToday: number;         // Cap: <= 2
  readonly lastZoneRollCheckAtMs: number;      // Chặn spam chuyển cổng zone
  readonly legendaryPityScore: number;         // Pity ngầm theo hoạt động Online thật
  readonly lastLegendaryTriggerAtMs: number;
  readonly activeEncounter: {
    readonly encounterId: string;
    readonly expiresAtMs: number;              // 15-30 phút hết hạn tự trả lại bể
  } | null;
}
```
- **Kiểm định `public._check_save_payload` (`v100+`):** `commonClaimedToday ∈ [0, 2]`; `legendaryPityScore >= 0`; mọi phần thưởng từ `UQ-*` và `RQ-LEG-*` phải có biên lai tương ứng trong `ProgressReceiptLedger.ts` (khóa chống nhận lặp khi tải lại save) và danh sách thưởng **cấm chứa trang bị hoàn chỉnh (`0 equipmentRolls`)**.
