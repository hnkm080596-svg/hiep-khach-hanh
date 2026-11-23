# Chương #17 — Hệ Thống Môn Phái Võ Lâm (Kim Dung)

- **Trạng thái:** ✅ Đã chốt — `v2.6 — Code-Aligned` (`2026-11-21` — **HOÀN TẤT `5/5` BỘ NGŨ HÀNH MÔN PHÁI MỞ MÀN**: Kim Thiếu Lâm [`17B`], Mộc Ngũ Độc [`17D`], Thủy Đào Hoa Đảo [`17E`], Hỏa Cái Bang [`17F`], Thổ Võ Đang [`17C`])
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc trên `master` cần thay thế / tiến hóa:** `src/data/world/WorldSectCatalog.ts` (`ngu_uan`, `kiem_tong`, `tran_nhac` & bảng map `HOME_SECT_BY_PATH`), `src/core/player/{CultivationPathKit,CultivationPathSystem,CultivationPathRegistry}.ts`, `src/core/quest/NpcInteractionAuthority.ts` (`HOME_SECT_LIST`), `game/tests/architecture/cultivationPathIsolation.test.ts`

---

## 1. Định Vị: Môn Phái Là Cái Gốc & Điểm Đặc Sắc Nhất Của Game

- **Tinh thần Kim Dung Truyện:** Lấy cảm hứng từ hệ thống môn phái kinh điển trong tiểu thuyết Kim Dung (Thiếu Lâm, Võ Đang, Hoa Sơn, Cái Bang, Nga Mi, Nhật Nguyệt Thần Giáo… — không dùng 3 tiên tông rập khuôn `Ngũ Uẩn / Kiếm Tông / Trấn Nhạc` của `WorldSectCatalog.ts`).
- **Làm từng phái một, không rập khuôn công nghiệp:**
  - Tuyệt đối không tạo hàng loạt môn phái giống hệt nhau chỉ đổi tên chiêu thức và màu sắc.
  - Mỗi Môn Phái được phát triển **từ từ theo lộ trình từng phái một**: mỗi phái sở hữu **bộ Sơn Môn 2.5D riêng**, **câu chuyện nhập môn riêng**, **hệ thống / tài nguyên đặc trưng riêng biệt** mang dấu ấn phái đó, và **Tâm Pháp Trấn Phái độc quyền**.

---

## 2. Vòng Đời Gia Nhập & Phản Phái (Luật Đã Chốt)

### 2.1. Khởi đầu: 100% Nhân Vật Là `Vô Môn Vô Phái` (Tán Tu)
- Mọi nhân vật khi mới tạo **đều xuất phát ở trạng thái `Vô Môn Vô Phái` (`martialSectId = null`)**.
- Giai đoạn Vô Môn Vô Phái, người chơi tự do phiêu bạt bản đồ 2.5D, học các bộ võ học / Tâm Pháp Tán Tu / Giang Hồ cơ bản (Chương #5 & #8), rèn Ngũ Căn và chọn 1 trong 5 Nghề Ngũ Hành trước khi quyết định bái nhập sơn môn nào.

### 2.2. Gia nhập 1 Môn Phái duy nhất & Điều kiện Khảo Nghiệm
- Tại một thời điểm, một nhân vật **chỉ được phép gia nhập duy nhất `1` Môn Phái**.
- Việc nhập môn diễn ra trực tiếp tại **Sơn Môn / NPC Trưởng Lão / Chưởng Môn** thông qua **chuỗi khảo nghiệm nhập môn riêng** của phái đó (có thể yêu cầu phẩm hạnh/danh tiếng, vượt thử thách thực chiến hoặc hoàn thành ủy thác sơn môn — chi tiết thiết kế riêng theo từng phái).

### 2.3. Luật `Phản Phái` (Phản Sư / Ly Phái)
Người chơi **có thể Phản Phái** (chủ động phản sư để rời phái hoặc bị trục xuất vì phạm trọng giới môn quy), đi kèm hậu quả và kịch tính chuẩn Kim Dung:
1. **Mất toàn bộ quyền lợi môn phái cũ:**
   - Rơi về trạng thái không thuộc phái đó, xóa bỏ chức vị (Ngoại Môn / Nội Môn / Chân Truyền / Hộ Pháp) và điểm cống hiến sơn môn cũ.
   - **Khóa quyền sử dụng toàn bộ Tâm Pháp Trấn Phái (`sectExclusive: true`), Bị Động Trấn Phái & Hệ thống đặc trưng** của phái cũ *(giữ lại kỹ năng Giang Hồ/Tán Tu chung)*.
2. **Trừng phạt & Truy Sát Nội Môn:**
   - Gắn trạng thái **Phản Đồ (`betrayalRecord`)**: NPC / hộ pháp sơn môn cũ chuyển sang thái độ thù địch hoặc phát lệnh **truy sát nội môn / thanh danh biến động** khi đặt chân vào địa bàn phái đó.
   - Áp dụng **thời gian chờ (`cooldown`) hoặc điều kiện chuộc lỗi / khảo nghiệm nghi ngờ** trước khi một Môn Phái mới dám thu nạp kẻ từng phản sư.
3. **Lưu dấu vĩnh viễn trong đời hiện tại:** Lịch sử Phản Phái được khắc thẳng vào **Minh Ký / Sử sách đời đó**.

### 2.4. Không có Trọng Tu — Chuyển Phái Duy Nhất Qua Con Đường `Phản Phái`
- Vì đã **bỏ hoàn toàn Vẫn Đạo tử vong / Trọng Tu** (Chương #7), quyết định chọn Môn Phái mang sức nặng thật: muốn rời phái cũ sang phái mới, người chơi bắt buộc đi qua quy trình **Phản Phái** (chịu khóa Trấn Phái cũ, truy sát nội môn và thử thách tẩy oan/cooldown trước khi bái sư phái mới).

---

## 3. Kho Dữ Liệu Nguồn 15 Bộ Kim Dung & Kiến Trúc `MartialSectKit` / `MartialSectSystem` (Tiến Hóa Luật A13)

- **Bách Khoa Toàn Thư 15 Bộ Tiểu Thuyết Kim Dung:** Toàn bộ danh mục, sử liệu Việt–Hán, đính chính ngoại truyện, diễn biến 6 đại phái xuyên thời đại, võ học–binh khí và gợi ý `signatureMechanic` cho từng môn phái / bang hội / thế gia từ *Việt Nữ Kiếm* đến *Uyên Ương Đao* đã được tổng hợp đầy đủ tại **[Phụ Lục 17A — 17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)**, phân loại sẵn theo **2 trục** (6 Hệ Hình Thế Lực × 3 Hạng Vai Trò Triển Khai: *Phái Người Chơi Chính / Phái Phụ–Kỳ Ngộ / Thế Lực NPC*).

Thay thế `WorldSectCatalog.ts` và nâng cấp triết lý cô lập của **Luật A13** từ 4 Hệ Tu Luyện cố định sang **Hệ thống Môn Phái**:

1. **Tách độc lập Môn Phái khỏi Tâm Pháp Chiến Đấu (Chương #8):**
   - `WorldSectCatalog.ts` trên `master` đang ép cứng `HOME_SECT_BY_PATH` (`spell -> ngu_uan`, `sword -> kiem_tong`, `body -> tran_nhac`).
   - Sang v2: **`MartialSectId | null` độc lập hoàn toàn với 4 Executor hộp Tâm Pháp Chiến Đấu**. Một đệ tử Thiếu Lâm vẫn có thể đổi hộp Tâm Pháp Chiến Đấu linh hoạt để phối chiêu thực chiến, trong khi bản sắc sâu nhất đến từ **Cơ chế đặc trưng của Môn Phái + Bộ Trấn Phái `sectExclusive: true`**.
2. **Hợp đồng `MartialSectModule` (Đăng ký qua `MartialSectRegistry`):**
   - Lõi game (`Core`, `WorldCombatRuntime`, `SaveSystem`) **TUYỆT ĐỐI không được `if (sectId === '...')`**; từng Môn Phái là 1 thư mục module hoàn toàn độc lập, không import chéo lẫn nhau:

| Thành phần trong `MartialSectModule` | Nhiệm vụ bắt buộc cho mỗi phái |
|---|---|
| **`identity`** | `sectId`, **`sectElement` (`metal \| wood \| water \| fire \| earth`)**, tên phái, phe phái (*Chính Đạo / Tà Phái / Trung Lập*), `hubZoneId` (Sơn Môn 2.5D), danh sách NPC chủ chốt. |
| **`entryTrial`** | Điều kiện gia nhập từ `Vô Môn Vô Phái`, chuỗi nhiệm vụ / thí luyện nhập môn đặc thù. |
| **`signatureMechanic`** | **Hệ thống & tài nguyên đặc trưng chỉ phái này sở hữu** (hooks vào `WorldCombatRuntime` / giao diện / hoạt động Sơn Môn). |
| **`ranksAndDuties`** | Hệ thống cấp bậc chức vị (*Ngoại Môn → Nội Môn → Chân Truyền → Hộ Pháp*), nhiệm vụ tuần / cống hiến sơn môn. |
| **`heartMethods`** | Các bộ Tâm Pháp Tu Luyện & Tâm Pháp Chiến Đấu mang cờ `sectExclusive: true` (tự động khóa khi Phản Phái). |
| **`betrayalPolicy`** | Quy tắc Phản Phái, mức phạt truy sát NPC phái cũ, điều kiện hòa giải / cooldown bái sư phái mới. |
| **`validatePersistedState`** | Validator riêng kiểm tra slice trạng thái đặc thù của phái ở biên `public._check_save_payload` (`v100+`). |

### Khung Ngũ Hành `5` Môn Phái Mở Màn *(Hoàn tất `5/5`: `3 Chính · 1 Trung · 1 Tà` — Đã chốt toàn bộ đặc tả `17B–17F`)*

| Hành Ngũ Hành | Môn Phái | Phe Phái | Cơ Chế Đặc Trưng Riêng | Trạng Thái |
|---|---|---|---|---|
| **Kim (金)** | **Thiếu Lâm Tự** | Chính Đạo | `Phật Pháp vs Lệ Khí` (Luật Tảo Địa Tăng), 3 Đường Quyền–Côn–Đao (*La Hán Bàn Nhược · Vi Đà Phục Ma · Nhiên Mộc Từ Bi*), cán cân **Xuất Gia vs Tục Gia** & *Thập Bát Đồng Nhân Hạng*. | ✅ Đã chốt ([17B](./17b-sect-01-thieu-lam.md)) |
| **Mộc (木)** | **Ngũ Độc Giáo** *(Ngũ Tiên Giáo)* | **Tà Phái** *(Độc Tông Miêu Cương)* | **Ngũ Cổ Độc Dẫn**, nuôi **`Bản Mệnh Cổ`** tại Vạn Độc Quật, thanh hai lưỡi **`Độc Chướng Nội Thân`** (`30–75` Vùng Ngọt vs `> 80` Phản Thệ Chủ), 3 Hộp (*Kim Xà Tỏa Hồn · Hàm Sa Xạ Ảnh · Vạn Cổ Thực Tâm*), trú ẩn `relay` tên Đỏ. | ✅ Đã chốt ([17D](./17d-sect-03-ngu-doc.md)) |
| **Thủy (水)** | **Đào Hoa Đảo** *(Đông Hải)* | **Trung Lập** *(Kỳ Môn Ẩn Thế)* | **Bát Quái Bát Môn** & **Nghịch Chuyển Ngũ Hành**, âm công **`Bích Hải`** so `Thần` đốt Nội Lực / phá Tâm Thần *(rủi ro `Âm Khí Phản Phệ`)*, **`Bách Nghệ Nhập Đạo`** + *Cửu Hoa Ngọc Lộ Hoàn*, án **`Đoạn Cân Lệnh`**. | ✅ Đã chốt ([17E](./17e-sect-04-dao-hoa-dao.md)) |
| **Hỏa (火)** | **Cái Bang** *(Thiên Hạ Đệ Nhất Bang)* | Chính / Giang Hồ | Mạng lưới **Khất Cái `1→9` Túi** (`Tình Báo` mỏ/Boss/Truy Nã), đối xứng **Ô Y vs Tịnh Y**, **Hào Khí Phần Thiên & Túy Hào** (*Kiệt Khí*), *Hỗn Thiên Công → Thiên Long Thần Công*, 3 Hộp (*Hàng Long Thập Bát · Đả Cẩu Bổng Pháp · Túy Hỏa Liên Hoa*), án **`Huyết Sát Lệnh`**. | ✅ Đã chốt ([17F](./17f-sect-05-cai-bang.md)) |
| **Thổ (土)** | **Võ Đang Phái** | Chính Đạo | Vòng động **`Thái Cực Lưỡng Nghi`** (`Âm ↔ Dương`), **`Tá Lực Đả Lực`**, **Độ Thuần Hậu Kỳ** (*Thuần Dương Vô Cực*), 3 Đường Kiếm–Quyền–Khí Trận (*Thái Cực Vô Chiêu · Lưỡng Nghi Hóa Kình · Chân Võ Thất Tiệt*), giữ thiết luật Sát Khí. | ✅ Đã chốt ([17C](./17c-sect-02-vo-dang.md)) |

#### Vòng Tương Khắc Cơ Chế Thực Chiến `5` Phái Ngũ Hành
- **Hỏa (`Cái Bang`) → khắc Kim (`Thiếu Lâm`):** *Long Ngâm Bộc Hỏa* & *Hàng Long Thập Bát* dồn sát thương chí dương xuyên Giáp Ngoại Gia / *Kim Chung Tráo* của Tăng Nhân bền bỉ.
- **Kim (`Thiếu Lâm`) → khắc Mộc (`Ngũ Độc`):** *Đại Lực Kim Cang* / *Nhiên Mộc* áp sát dứt điểm nhanh vào thân mỏng ("Giấy") và *Tẩy Tủy* của Dịch Cân Kinh kháng Cổ Độc của Ngũ Độc.
- **Mộc (`Ngũ Độc`) → khắc Thổ (`Võ Đang`):** *Băng Tàm Cổ* cắt `-50%` hồi phục và DoT 5 Cổ xuyên Giáp phá thế đánh dài hơi tích *Thái Cực Ý* của Võ Đang.
- **Thổ (`Võ Đang`) → khắc Thủy (`Đào Hoa Đảo`):** Độ dày `Thần` + Thổ Giáp của Võ Đang kháng sóng *Bích Hải*, còn *Thê Vân Đạp Không* 2 nhịp áp sát cắt Kênh Dẫn ép *Âm Khí Phản Phệ*.
- **Thủy (`Đào Hoa Đảo`) → khắc Hỏa (`Cái Bang`):** Âm công *Bích Hải* đốt trực tiếp Nội Lực vốn tiêu hao cực nặng của *Hàng Long Thập Bát*, đẩy Cái Bang rơi vào trạng thái **`Kiệt Khí`** & phá thế `Túy Hào`.

> *(Ghi chú định hướng mở rộng sau Bộ 5 Ngũ Hành từ kho `17A`: **Hoa Sơn** — phân tranh Khí Tông vs Kiếm Tông; **Minh Giáo / Nhật Nguyệt**...; chi tiết sẽ mở thêm khi bổ sung #6..N.)*

---

## 4. Lộ Trình Triển Khai Từng Phái Một (Incremental Rollout)

- **Giai đoạn 0 — Nền móng (`Đợt 2 / 4`):**
  1. Dỡ bỏ 3 tiên tông cũ (`ngu_uan`, `kiem_tong`, `tran_nhac`) khỏi `WorldSectCatalog.ts` và gỡ alias cứng trong `NpcInteractionAuthority.ts` (Chương #15).
  2. Xây dựng `MartialSectSystem`, `MartialSectRegistry`, trạng thái **Vô Môn Vô Phái (Tán Tu)** hoàn chỉnh, giao diện Môn Phái nền, khung **Phản Phái** và kiểm thử cô lập **`martialSectIsolation.test.ts`** (kế thừa từ `cultivationPathIsolation.test.ts` ở Chương #8).
- **Giai đoạn 1 → N — Làm lần lượt từng Môn Phái Kim Dung (`Vertical Slice`):**
  - Mỗi đợt mở thêm đúng **`1` Môn Phái hoàn chỉnh** gồm: **Sơn Môn 2.5D (Map Studio)** + **NPC & Chuỗi Nhiệm vụ Nhập Môn** + **1 Hệ thống Đặc trưng riêng biệt** + **Tâm Pháp Trấn Phái** + **Kịch bản & Hình phạt Phản Phái** + **Thành Tựu / Danh Hiệu phái**.
  - **Bộ `5` Ngũ Hành Mở Màn (✅ Đã chốt trọn bộ đặc tả `5/5`):**
    1. **Thiếu Lâm Tự** (`Hành Kim · Chính Đạo`) — [17b-sect-01-thieu-lam.md](./17b-sect-01-thieu-lam.md)
    2. **Võ Đang Phái** (`Hành Thổ · Chính Đạo`) — [17c-sect-02-vo-dang.md](./17c-sect-02-vo-dang.md)
    3. **Ngũ Độc Giáo** (`Hành Mộc · Tà Phái`) — [17d-sect-03-ngu-doc.md](./17d-sect-03-ngu-doc.md)
    4. **Đào Hoa Đảo** (`Hành Thủy · Trung Lập`) — [17e-sect-04-dao-hoa-dao.md](./17e-sect-04-dao-hoa-dao.md)
    5. **Cái Bang** (`Hành Hỏa · Chính / Giang Hồ`) — [17f-sect-05-cai-bang.md](./17f-sect-05-cai-bang.md)
  - *(Các đợt mở rộng tiếp theo `#6..N` tiếp tục bám kho sử liệu [17a-kim-dung-sects-encyclopedia.md](./17a-kim-dung-sects-encyclopedia.md)).*
