# Phụ Lục 14A — Dược Thảo Thực Tế (`16` Loài), Vườn Dược Vân Tê Đảo, Lò Đan (`Y Thuật`) & Độc Thất (`Độc Thuật`) (`v3.2`)

> **Phiên bản:** `v3.2 — Unified Wuxia (Real Herbs & Authentic Crafting)` | **Trích xuất & Đối chiếu nguồn gốc:** *Giang Hồ Truyện 1* (`《下一站江湖Ⅰ》`), *Hà Lạc Quần Hiệp Truyện* (`《河洛群侠传》` Việt Hóa v1.33), *Võ Lâm Quần Hiệp Truyện* (`《侠客风云传》`) & Thực vật học Đông Y | **Liên chương:** [01 — Ba Quỹ & Save Schema v3](./01-core-loop-time-save.md), [02A — Đại Thế Giới WS3D](./02a-world-towns-routes-topology.md), [06 — Thân Thể & Kỳ Kinh Bát Mạch](./06-body-meridians-ngucan.md), [10 — Chỉ Số 7 Tầng & Đường Ống Sát Thương](./10-combat-pipeline-stats-elements.md), [14 — 6 Lục Nghệ & Chợ Ký Gửi](./14-professions-production-market.md), [20 — Vân Tê Đảo 3D](./20-gia-vien-huu-nhan-3d.md).

---

## 1. Khảo Cứu Nguồn Gốc Võ Hiệp & Thanh Lọc 100% Dược Thảo Giả Tưởng (`v3.2`)

### 1.1. Tuyên Ngôn Thanh Lọc Di Sản Placeholder
Kể từ bản thiết kế **`v3.2`**, toàn bộ các vật phẩm thảo dược hư cấu kiểu Tu Tiên / placeholder cũ trong `InventoryBagCatalog.ts`, `wuXingProfessionCatalog.ts` và `wuXingWorldNodes.ts` bị **gỡ bỏ hoàn toàn** và thay thế bằng **`16` loài dược thảo & độc thảo có thật ngoài đời** (12 dược thảo + 4 độc thảo), có danh pháp khoa học Latinh chính xác, đặc điểm hình thái thực vật học chuẩn xác và nguồn đối chiếu trực tiếp từ 3 tượng đài võ hiệp kinh điển:

| Mã Cũ Bị Gỡ Bỏ (Cấm Dùng Lại) | Trạng Thái `v3.2` | Quy Đổi Sang Hệ Dược Thảo Thực Tế `14A` |
|---|---|---|
| `hat_giong_duoc` | **Xóa bỏ hoàn toàn** | Thay bằng `16` loại hạt/mầm giống thật: `seed_<herb_id>` (`seed_cam_thao` .. `seed_man_da_la`). |
| `thao_moc_nen` | **Xóa bỏ hoàn toàn** | Tách thành các vị thuốc nền Hậu Thiên thật: `cam_thao`, `duong_quy`, `tam_that`. |
| `duoc_thuy` | **Xóa bỏ hoàn toàn** | Thay bằng chế tác trực tiếp từ thảo dược thật (`kim_ngan_hoa`, `phuc_linh`, `cam_thao`). |
| `co_duoc_lieu` | **Xóa bỏ hoàn toàn** | Tách thành dược thảo Tông Sư thật: `ha_thu_o`, `hoang_tinh`, `nhan_sam`. |
| `linh_thao`, `bach_ngan_thao` | **Xóa bỏ hoàn toàn** | Tách thành trân phẩm Đại Tông Sư thật: `linh_chi`, `dong_trung_ha_thao`, `thien_son_tuyet_lien`. |
| `linh_chi_thao` *(tiêu thụ trực tiếp `+1 tiLi`)* | **Xóa bỏ hoàn toàn** | Tách rạch ròi: nguyên liệu nấm thật **`linh_chi`** (*Ganoderma lucidum*) + nhóm **6 Đan Lục Căn Vĩnh Viễn** (`luc_can_elixir`) bào chế tại Lò Đan. |

### 1.2. Bảng Đối Chiếu Dữ Liệu Trích Xuất Primary Source
Mọi thảo dược và đơn phương trong phụ lục này đều được đối chiếu trực tiếp từ dữ liệu gốc:
1. **Giang Hồ Truyện 1 (`《下一站江湖Ⅰ》` — `resources.assets` DB):**
   - Bảng dược liệu `item_base` (`cat = 401014`, ID `10601–10641` & `28003–28210`): *Đương Quy (`10601`)*, *Phụ Tử (`10610`)*, *Cam Thảo (`10614`)*, *Nhân Sâm (`10615`, `28004`)*, *Hoàng Tinh (`10616`)*, *Phục Linh (`10617`, `10632`)*, *Kim Ngân Hoa (`10620`, `28201`)*, *Đông Trùng Hạ Thảo (`10633`, `28101`)*, *Thiên Niên Tuyết Liên (`10640`, `1044`)*, *Thiên Niên Linh Chi (`28003`)*, *Thiên Niên Hà Thủ Ô (`10043`, `28107`)*.
   - Bảng luyện đan `item_combine` (`kind = 2`, ID `13313–13346`) & hiệu ứng `spelleffect` (`100300–102160`): *Kim Sang Dược (`10102`)*, *Đại Hoàn Đan (`10108`)*, *Thần Long Tái Tạo Cao (`10110`)*, *Thiên Linh Nguyên Dương Đan (`10111`)*, *Sinh Mạch Tán (`10117`)*, *Cửu Hoa Hoàn (`10206`)*, *Minh Triệt (`10200`)*, *Linh Chi Sấu Hồn Đan (`10034`)*, bộ đan Lục Căn Linh Thảo Thâm Cốc (`10209–10214`: *Phá Vọng Vô Trần Đan, Minh Tâm Kiến Tính Đan, Tẩy Tủy Đan, Hỗn Nguyên Đan, Man Lực Đan, Tật Phong Đan*), cùng độc hiệu *Kịch Độc (`100014200`)*, *Phụ Độc (`360`)*, *Thập Hương Nhuyễn Cân Tán (`108548159`)*.
2. **Hà Lạc Quần Hiệp Truyện (`《河洛群侠传》` — `viethoa v1.33/Config.zip` & `alchemyformulaitem.txt`):**
   - Dược liệu `NormalInventoryItem` (`cat = 402`): *Tam Thất — "Kim Bất Hoán" (`it40205`)*, *Phục Linh (`it40209`)*, *Thiên Sơn Tuyết Liên (`it40210`)*, *Thiên Niên Linh Chi (`it40211`)*, *Thâm Sơn Lão Sâm (`it40212`)*, *Thành Hình Hà Thủ Ô (`it40213`)*.
   - Đơn phương luyện đan & độc `alchemyformulaitem.txt` (`33 Drug + 17 Poison`): *Tiểu Hoàn Đan (`md0001`)*, *Giải Độc Hoàn (`md0002`)*, *Kim Sang Dược (`md0003` — chủ dược Tam Thất)*, *Thừa Khí Ẩm (`md0004`)*, *Ngưng Thần Thang (`md0007`)*, *Băng Tâm Giải Độc Đan (`md0012`)*, *Hổ Cốt Đoạn Tục Giao (`md0013`)*, *Sinh Sinh Tạo Hóa Đan (`it40117`)*, *Ngũ Độc Phấn (`it50201`)*, *Bích Tàm Cổ Độc (`it50202`)*.
3. **Võ Lâm Quần Hiệp Truyện (`《侠客风云传》` / *Tale of Wuxia*):**
   - Hệ thống Thái Dược (`Lv 0–80`): *Nhân Sâm*, *Đương Quy*, *Hoàng Tinh*, *Phục Linh*, *Phụ Tử*, *Kim Ngân Hoa*, *Cam Thảo*, *Đông Trùng Hạ Thảo* cùng hệ độc thảo *Đoạn Trường Thảo*, *Ô Đầu*, *Phụ Tử*, *Mạn Đà La*.
   - Hệ thống Luyện Đan & Độc Thuật: *Tiêu Dao Đan*, *Sinh Mạch Đan*, *Thừa Khí Ẩm*, *Tam Thuận Tán*, *Thanh Long Tán*, *Song Xung Ẩm* và cơ chế trúng độc trừ thuộc tính / rút khí huyết theo nhịp.

---

## 2. Danh Mục `16` Dược Thảo & Độc Thảo Thực Tế (`12` Dược Thảo + `4` Độc Thảo)

Phân bổ cân bằng chuẩn **4 loài / Bậc Cảnh Giới (`3 Dược Thảo + 1 Độc Thảo`)**, phủ trọn 4 Cảnh Giới Live (**`postnatal` Hậu Thiên · `innate` Tiên Thiên · `grandmaster` Tông Sư · `great_grandmaster` Đại Tông Sư**):

### 2.1. Bảng Danh Mục Chi Tiết `16` Loài

| # | Mã Vật Phẩm (`id`) | Mã Hạt/Mầm (`seedId`) | Tên Tiếng Việt (`nameVi`) | Tên Khoa Học (`latinName`) | Phân Loại | Phẩm Chất | Bậc Cảnh | Nguồn Võ Hiệp Đối Chiếu | Dược Tính Đông Y & Vai Trò Bào Chế |
|---:|---|---|---|---|---|---|---:|---|---|
| 1 | `cam_thao` | `seed_cam_thao` | **Cam Thảo** | *Glycyrrhiza uralensis* | Dược thảo (`medicinal`) | `common` | **1** (Hậu Thiên) | GHT1 (`10614`), VLQHT | Bổ tỳ ích khí, điều hòa chư dược, giải độc nhẹ; vị nền của *Kim Sang Dược*, *Thừa Khí Ẩm*, *Sinh Mạch Đan*. |
| 2 | `duong_quy` | `seed_duong_quy` | **Đương Quy** | *Angelica sinensis* | Dược thảo (`medicinal`) | `common` | **1** (Hậu Thiên) | GHT1 (`10601`), VLQHT | Bổ huyết hoạt huyết, điều khí dưỡng mạch; chủ dược của *Tiểu Hoàn Đan*, *Thừa Khí Ẩm*, *Đại Lực Hổ Cốt Hoàn*. |
| 3 | `tam_that` | `seed_tam_that` | **Tam Thất** | *Panax notoginseng* | Dược thảo (`medicinal`) | `uncommon` | **1** (Hậu Thiên) | HLQHT (`it40205`) | "Kim Bất Hoán" — chỉ huyết tán ứ, sinh cơ trị đao kiếm thương; chủ dược *Kim Sang Dược*, *Man Lực Long Cốt Đan*. |
| 4 | `phu_tu` | `seed_phu_tu` | **Phụ Tử** | *Aconitum carmichaelii* *(củ con)* | **Độc thảo (`toxic`)** | `uncommon` | **1** (Hậu Thiên) | GHT1 (`10610`), VLQHT | "Dược-độc đồng nguyên": sống chứa aconitin kịch độc làm *Ô Đầu Thôi Cốt Cao*, *Bán Bộ Thanh Độc*; bào chế lượng nhỏ trợ dương trong *Đại Lực Hổ Cốt Hoàn*. |
| 5 | `phuc_linh` | `seed_phuc_linh` | **Phục Linh** | *Wolfiporia extensa* | Dược thảo (`medicinal`) | `uncommon` | **2** (Tiên Thiên) | GHT1 (`10617`), HLQHT (`it40209`), VLQHT | Nấm ký sinh rễ tùng (không lá hoa); kiện tỳ an thần, định tâm khí; chủ dược *Sinh Mạch Đan*, *Ngưng Thần Tụ Khí Đan*, *Thái Hư Căn Cốt Đan*. |
| 6 | `kim_ngan_hoa` | `seed_kim_ngan_hoa` | **Kim Ngân Hoa** | *Lonicera japonica* | Dược thảo (`medicinal`) | `uncommon` | **2** (Tiên Thiên) | GHT1 (`10620`), VLQHT | Thanh nhiệt giải độc, kháng viêm tán nhiệt; chủ dược *Thanh Tâm Giải Độc Đan*, *Cửu Hoa Ngọc Lộ Hoàn*, dẫn hương cho *Thập Hương Nhược Cân Tán*. |
| 7 | `dan_sam` | `seed_dan_sam` | **Đan Sâm** | *Salvia miltiorrhiza* | Dược thảo (`medicinal`) | `rare` | **2** (Tiên Thiên) | Đông Y (*Thần Nông Bản Thảo*) & GHT1 | "Nhất vị Đan Sâm, công đồng Tứ Vật" — hoạt huyết thông lạc, dưỡng tâm; vị nâng bậc cho *Tiểu Hoàn Đan*, *Sinh Mạch Đan*, *Minh Tâm Kiến Tính Đan*. |
| 8 | `o_dau` | `seed_o_dau` | **Ô Đầu** | *Aconitum carmichaelii* *(củ mẹ)* | **Độc thảo (`toxic`)** | `rare` | **2** (Tiên Thiên) | VLQHT, Đông Y (mẫu căn của *Phụ Tử*) | Mẫu căn chứa độc tính mạnh gấp nhiều lần Phụ Tử, làm tê liệt kinh mạch; chủ dược của *Bán Bộ Thanh Độc*, *Thập Hương Nhược Cân Tán*, *Hắc Ngọc Đoạn Trường Độc*. |
| 9 | `ha_thu_o` | `seed_ha_thu_o` | **Hà Thủ Ô** | *Reynoutria multiflora* | Dược thảo (`medicinal`) | `rare` | **3** (Tông Sư) | GHT1 (`10043`, `28107`), HLQHT (`it40213`) | Bổ can thận, ích tinh huyết, cường cân tráng cốt; chủ dược *Cửu Hoa Ngọc Lộ Hoàn*, *Tật Phong Khinh Thân Đan*, *Thái Hư Căn Cốt Đan*. |
| 10 | `hoang_tinh` | `seed_hoang_tinh` | **Hoàng Tinh** | *Polygonatum sibiricum* | Dược thảo (`medicinal`) | `rare` | **3** (Tông Sư) | GHT1 (`10616`), VLQHT | Bổ khí dưỡng âm, tráng cân cốt, ích tinh tủy; chủ dược *Đại Hoàn Đan*, *Ngưng Thần Tụ Khí Đan*, *Thái Hư Căn Cốt Đan*. |
| 11 | `nhan_sam` | `seed_nhan_sam` | **Nhân Sâm** | *Panax ginseng* | Dược thảo (`medicinal`) | `epic` | **3** (Tông Sư) | GHT1 (`10615`), HLQHT (`it40204/40212`), VLQHT | "Bách thảo chi vương" — đại bổ nguyên khí, cố thoát sinh tân; chủ dược *Đại Hoàn Đan*, *Uyên Hải Nội Tức Đan*, *Sinh Sinh Tạo Hóa Đan*. |
| 12 | `doan_truong_thao` | `seed_doan_truong_thao` | **Đoạn Trường Thảo** | *Gelsemium elegans* | **Độc thảo (`toxic`)** | `epic` | **3** (Tông Sư) | VLQHT (`断肠草`) & cổ độc Miêu Cương | Còn gọi *Lá Ngón / Câu Vẫn*, toàn thân chứa gelsemine kịch độc cắt đứt kinh mạch; chủ dược *Hắc Ngọc Đoạn Trường Độc*, *Thập Hương Nhược Cân Tán*, *Tam Tiếu Tiêu Dao Tán*. |
| 13 | `linh_chi` | `seed_linh_chi` | **Linh Chi** | *Ganoderma lucidum* | Dược thảo (`medicinal`) | `epic` | **4** (Đại Tông Sư) | GHT1 (`28003`), HLQHT (`it40211`) | Nấm mộc nhĩ sơn mài quý (không lá hoa); bổ ngũ tạng, định tâm thần, điều hòa dược lực chí cao; chủ dược *Thái Hư Căn Cốt Đan*, *Sinh Sinh Tạo Hóa Đan*. |
| 14 | `dong_trung_ha_thao` | `seed_dong_trung_ha_thao` | **Đông Trùng Hạ Thảo** | *Ophiocordyceps sinensis* | Dược thảo (`medicinal`) | `legendary` | **4** (Đại Tông Sư) | GHT1 (`10633`, `28101`), VLQHT | Nấm ký sinh ấu trùng sâu bướm tuyết sơn (không phải cây lá); bổ phế ích thận, dưỡng nội tức; chủ dược *Thiên Linh Nguyên Dương Đan*, *Uyên Hải Nội Tức Đan*. |
| 15 | `thien_son_tuyet_lien` | `seed_thien_son_tuyet_lien` | **Thiên Sơn Tuyết Liên** | *Saussurea involucrata* | Dược thảo (`medicinal`) | `legendary` | **4** (Đại Tông Sư) | GHT1 (`10640`, `1044`), HLQHT (`it40210`) | Kỳ hoa vùng băng tuyết (tiếng Tạng: *Cáp Quả Tô Ba*); giải bách độc, khai khiếu định thần; chủ dược *Tuyết Liên Băng Tâm Đan*, *Sinh Sinh Tạo Hóa Đan*, *Minh Tâm Kiến Tính Đan*. |
| 16 | `man_da_la` | `seed_man_da_la` | **Mạn Đà La** | *Datura metel* | **Độc thảo (`toxic`)** | `legendary` | **4** (Đại Tông Sư) | VLQHT & y độc võ hiệp kinh điển | Toàn cây (đặc biệt hoa loa kèn tím trắng & quả gai) chứa scopolamine/atropine gây mê loạn thần kinh; chủ dược *Mạn Đà La Mê Hồn Cao* & *Tam Tiếu Tiêu Dao Tán*. *(Lưu ý thực vật học: Hạc Đỉnh Hồng vốn là khoáng thạch tín `As2O3` không thể gieo trồng; trong hệ Vườn Dược 4 bậc, `man_da_la` là cực phẩm độc thảo trồng được bằng hạt.)* |

### 2.2. Chuẩn Hình Thái Thực Vật Học Cho Icon & Nút 3D (`/assets/ui/wuxia-ui/icons/herbs/<id>.png`)
Toàn bộ 16 icon dược thảo được vẽ theo phong cách **Công Bút Tống–Minh (`工笔` mực tàu + màu khoáng chất)** trên nền tối trung tính, độ tương phản rõ ở kích thước ô túi `48×48px–68×68px`, **tuyệt đối trung thực với hình thái sinh học thực tế**:
- **Nhóm Rễ / Củ (`cam_thao`, `duong_quy`, `tam_that`, `dan_sam`, `ha_thu_o`, `hoang_tinh`, `nhan_sam`):** thể hiện rõ cấu trúc củ/rễ đặc trưng (*vỏ đỏ ruột vàng Cam Thảo*, *rễ đỏ chu sa Đan Sâm*, *củ hình người quả đỏ Nhân Sâm*, *thân rễ đốt chuỗi Hoàng Tinh*, *củ nâu vân mây lá tim Hà Thủ Ô*, *củ mắt gai chùm quả đỏ Tam Thất*).
- **Nhóm Nấm & Ký Sinh (`phuc_linh`, `linh_chi`, `dong_trung_ha_thao`):** **KHÔNG vẽ lá xanh hay cánh hoa** — `phuc_linh` là khối hạch nấm vỏ nâu ruột trắng phấn bám rễ thông; `linh_chi` là tán nấm hình thận bóng sơn mài đỏ nâu viền vàng; `dong_trung_ha_thao` là thân ấu trùng vàng đất có đốt chân mọc vòi nấm nâu sẫm từ đầu.
- **Nhóm Hoa & Độc Thảo (`kim_ngan_hoa`, `thien_son_tuyet_lien`, `phu_tu`, `o_dau`, `doan_truong_thao`, `man_da_la`):** *Kim Ngân Hoa* luôn có **cặp hoa trắng–vàng nở song song**; *Thiên Sơn Tuyết Liên* có **lá bắc màng mờ trắng ngà ôm cụm hoa ống tím thẫm**; *Phụ Tử / Ô Đầu* mang **hoa mũ giáp tím chàm** cùng củ con/củ mẹ hình đầu quạ; *Đoạn Trường Thảo* là **dây leo lá nhẵn hoa phễu vàng điểm chấm cam đỏ**; *Mạn Đà La* có **hoa loa kèn lớn trắng viền tím đậm kèm quả nang tròn đầy gai nhọn**. *(Prompt tạo ảnh chi tiết của từng loài nằm trong `ported_herbs_recipes.json -> herbs[].botanicalVisualPrompt`.)*

---

## 3. Trồng Trọt Tại Vườn Dược Vân Tê Đảo (`tieu_vien_gia_vien`) & Thu Hái 3D Dã Ngoại

### 3.1. Vòng Đời Gieo Trồng Tại `Vườn Dược` (`HomesteadSystem.ts` — Luật WWM Trừ Khi Thu Hoạch)
Vườn Dược tại **Vân Tê Đảo (`tieu_vien_gia_vien`, điểm neo `art_trong_duoc`)** vận hành trên cùng cấu trúc `plots` (`plot_1 .. plot_8`) trong `SixArtsHomesteadState`:
1. **Nguồn Hạt/Mầm Giống (`seed_<herb_id>`):**
   - **Thu hái nút 3D dã ngoại:** Mỗi lần hái nút dược thảo dã ngoại có **`35%`** tỷ lệ rớt kèm `1` hạt/mầm giống cùng loài (tăng thêm bởi `Phúc Duyên`).
   - **Thương Hội NPC / Dược Phô (Solo Self-Sufficient):** Bán hạt giống Bậc 1–2 bằng Bạc (áp phụ phí Solo `+20%..35%`, khóa chống arbitrage `NPC_sell <= 0.50 * NPC_buy`); hạt giống Bậc 3–4 ưu tiên rớt từ dã ngoại, Bí Cảnh hoặc mua qua **Chợ Ký Gửi**.
2. **Gieo Hạt (`plant_plot` — `0 Hoạt Lực`):**
   - Tiêu hao `1` vật phẩm `seed_<herb_id>` từ `StorageBag -> Nguyên Liệu`, chọn ô đất trống trên Vân Tê Đảo.
   - **Chi phí `Hoạt Lực` lúc gieo = `0`** (đúng luật WWM tại Ch. #20).
   - Đồng hồ sinh trưởng chạy theo thời gian thực (`completesAtMs = plantedAtMs + growMinutes * 60_000`), tiếp tục chín bình thường khi offline (`settleOffline`), sau khi chín thì **dừng chờ người chơi tự tay thu hoạch** (`0` auto-harvest, `0` auto-replant).
3. **Thu Hoạch (`harvest_plot` — Trừ `Hoạt Lực` Duy Nhất Khi Thành Công):**
   - Chỉ khi `nowMs >= plot.completesAtMs`, người chơi bấm thu hoạch (chạy animation hái dược `2.5s` theo phong cách `2.B` *Tale of Wuxia*, không minigame tay).
   - Trừ đúng `harvestHoatLuc` từ **Quỹ 1 `Hoạt Lực` (`240/24h`)**. Nếu không đủ `Hoạt Lực`, cây giữ nguyên trạng thái chín, không mất cây.
   - Sản lượng thực nhận đổ thẳng vào **`StorageBag -> Nguyên Liệu` (`category: 'herb'`)**:
     $$\text{Yield}_{\text{thực}} = \text{round}\Big(\text{randInt}(\text{Min}, \text{Max}) \times \big(1 + \text{fortuneYieldBonusRate}\big) \times \text{eff}_{\text{art}}\Big)$$
     trong đó `fortuneYieldBonusRate = 0.005 × Phúc Duyên` (tối đa `+50%` ở `100`), và `eff_art = 1.00 .. 1.60` theo điểm `y_thuat` (dược thảo) hoặc `doc_thuat` (độc thảo).
   - Ngoài ra có **`20%`** cơ hội hoàn lại `1` `seed_<herb_id>` khi thu hoạch.
   - **Quan trọng (`v3.2`):** Gieo trồng & thu hoạch tại Vườn Dược chỉ tạo **nguyên liệu thảo dược thật**, **KHÔNG** cấp điểm EXP nghề `y_thuat` / `doc_thuat` miễn phí (xem Luật EXP Mục 6).

### 3.2. Bảng Thông Số Canh Tác & Phân Bố Vùng Thu Hái 3D (`16` Loài)

| Loài (`id`) | Bậc | Thời Gian Chín (`growMinutes`) | Phí `Hoạt Lực` Thu Hoạch | Sản Lượng Nền (`Min–Max`) | Khu Vực Nút Thu Hái 3D Wave 1 Live (`worldZones[]`) |
|---|---:|---:|---:|---:|---|
| `cam_thao` | 1 | `5 phút` | `4` | `3–5` | `zone_starter_courtyard`, `town_gia_hung`, `road_so_cap_giang_nam` |
| `duong_quy` | 1 | `6 phút` | `4` | `3–5` | `zone_starter_courtyard`, `town_gia_hung`, `road_so_cap_giang_nam` |
| `tam_that` | 1 | `8 phút` | `5` | `2–4` | `town_gia_hung`, `road_so_cap_giang_nam`, `sect_tung_son_thieu_lam` |
| `phu_tu` *(độc)* | 1 | `10 phút` | `6` | `2–4` | `road_so_cap_giang_nam`, `sect_cai_bang`, `road_hiem_dia_tay_nam` |
| `phuc_linh` | 2 | `12 phút` | `6` | `2–4` | `town_lac_duong`, `sect_tung_son_thieu_lam`, `sect_vo_dang` |
| `kim_ngan_hoa` | 2 | `12 phút` | `6` | `3–5` | `town_gia_hung`, `town_lac_duong`, `sect_vo_dang` |
| `dan_sam` | 2 | `15 phút` | `7` | `2–4` | `town_lac_duong`, `sect_tung_son_thieu_lam`, `sect_cai_bang` |
| `o_dau` *(độc)* | 2 | `18 phút` | `8` | `2–3` | `sect_cai_bang`, `road_hiem_dia_tay_nam`, `town_hac_thuy` |
| `ha_thu_o` | 3 | `22 phút` | `9` | `2–3` | `sect_vo_dang`, `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam` |
| `hoang_tinh` | 3 | `22 phút` | `9` | `2–3` | `sect_vo_dang`, `sect_dao_hoa_dao`, `sect_tung_son_thieu_lam` |
| `nhan_sam` | 3 | `30 phút` | `10` | `1–3` | `sect_vo_dang`, `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam` |
| `doan_truong_thao` *(độc)* | 3 | `28 phút` | `10` | `1–3` | `road_hiem_dia_tay_nam`, `town_hac_thuy`, `sect_ngu_doc` |
| `linh_chi` | 4 | `40 phút` | `12` | `1–2` | `sect_dao_hoa_dao`, `road_hiem_dia_tay_nam`, `town_hac_thuy` |
| `dong_trung_ha_thao` | 4 | `45 phút` | `14` | `1–2` | `road_hiem_dia_tay_nam`, `town_hac_thuy` |
| `thien_son_tuyet_lien` | 4 | `50 phút` | `15` | `1–2` | `sect_dao_hoa_dao`, `town_hac_thuy` |
| `man_da_la` *(độc)* | 4 | `45 phút` | `14` | `1–2` | `town_hac_thuy`, `sect_ngu_doc` |

### 3.3. Quy Tắc Nút Thu Hái 3D Dã Ngoại & Chống Lách `Solo ↔ Online`
- **Thay thế 100% nút dược thảo cũ trong `wuXingWorldNodes.ts`:**
  - Nút thường (`unlimited` / hồi nhanh `30–45s`, tốn `4–7 Hoạt Lực` khi hái thành công): tập trung dược thảo Bậc 1–2 tại *Thạch Khê Thôn*, *Thủy Vân Trấn*, *Quan Đạo Giang Nam*, *Trung Châu Thành*.
  - Nút hiếm (`contested`, hồi `90–180s`, tốn `9–15 Hoạt Lực` khi hái thành công): dược thảo & độc thảo Bậc 3–4 tại *Võ Đang Sơn*, *Đào Hoa Đảo*, *Thất Bàn Sơn Đạo*, *Ô Nham Biên Trấn*, *Vạn Độc Quật*.
- **Ánh xạ mở rộng Đợt 2 (`10` vùng `wild_*` tại Ch. #02A):** *Trúc Lâm Giang Nam* (Bậc 1) · *Chân Núi Tung Sơn* (Bậc 2) · *Đồi Dược Giang Nam* (Bậc 3 dược thảo) · *Vách Đá Hắc Sơn* (Bậc 3–4 trân phẩm) · *Ô Lĩnh Độc Lâm* (Bậc 3–4 độc thảo: `doan_truong_thao`, `man_da_la`).
- **Luật chống lách đổi chế độ (`Ch. #02 §4`):** Khi chuyển đổi giữa `solo` và `online_hub`, thời điểm hồi của mọi nút dược thảo hiếm luôn lấy **`max(localReadyAtMs, serverReadyAtMs)`**.

---

## 4. Lò Đan (`Y Thuật`, `0..200`) — `18` Công Thức Bào Chế Thực Chiến & Lục Căn

Mọi công thức `Y Thuật` được bào chế tại **Lò Đan Vân Tê Đảo (`art_y_thuat`)** hoặc **Y Quán** trong 5 Thành Trấn (thời lượng animation `2.6s`, trừ `Hoạt Lực` + thảo dược + Bạc duy nhất khi `status === 'awarded'`). Thành phẩm cất vào **`StorageBag -> Đan Dược` (`tab: 'pills'`)**.

### 4.1. Nhóm Đan Hồi Khí Huyết & Chân Khí Thực Chiến (`combat_heal` & `combat_mp` — `8` Công Thức)
- **Được phép dùng trực tiếp trong chiến đấu** (miễn khóa `in-combat stat/build lock` của `v3.2`, gắn phím tắt nhanh hoặc uống từ ngăn `Đan Dược`).
- Mọi hồi phục HP đều nhân trực tiếp với **`healingEffectiveness`** (Ch. #10 — tôn trọng debuff giảm hồi máu như *Băng Tàm Cổ* / *Bán Bộ Thanh Độc* / *Hắc Ngọc Đoạn Trường Độc*, sàn `10%`). Hồi theo nhịp (`HoT`) chạy chuẩn **`1 lượt = 2.0 giây`** trên `GameClock`.

| Công Thức (`id`) | Tên Thành Phẩm | Loại | Yêu Cầu `y_thuat` | `Hoạt Lực` / Bạc | EXP `y_thuat` | Nguyên Liệu Thực Tế | SL | Hiệu Ứng Thực Chiến & Hồi Chiêu (`CD`) |
|---|---|---|---:|---:|---:|---|---:|---|
| `recipe_kim_sang_duoc` | **Kim Sang Dược** (`kim_sang_duoc`) | `combat_heal` | `0` | `8` / `25` | `+50` | `tam_that ×2`, `cam_thao ×2` | `2` | Hồi ngay **`350 HP + 12% MaxHP`** · `CD 12s` |
| `recipe_tieu_hoan_dan` | **Tiểu Hoàn Đan** (`tieu_hoan_dan`) | `combat_heal` | `35` | `10` / `60` | `+85` | `duong_quy ×2`, `tam_that ×2`, `dan_sam ×1` | `2` | Hồi ngay **`900 HP + 18% MaxHP`** + HoT `4% MaxHP / 2s` trong `6s` · `CD 18s` |
| `recipe_cuu_hoa_ngoc_lo_hoan` | **Cửu Hoa Ngọc Lộ Hoàn** (`cuu_hoa_ngoc_lo_hoan`) | `combat_heal` | `95` | `14` / `150` | `+140` | `kim_ngan_hoa ×3`, `ha_thu_o ×2`, `nhan_sam ×1` | `2` | Hồi ngay **`2,200 HP + 28% MaxHP`** + `15% MaxMP` + HoT `5% MaxHP / 2s` (`6s`) · `CD 25s` |
| `recipe_sinh_sinh_tao_hoa_dan` | **Sinh Sinh Tạo Hóa Đan** (`sinh_sinh_tao_hoa_dan`) | `combat_heal` | `155` | `20` / `360` | `+220` | `nhan_sam ×2`, `linh_chi ×1`, `thien_son_tuyet_lien ×1`, `dong_trung_ha_thao ×1` | `1` | Hồi ngay **`55% MaxHP + 35% MaxMP`**, giải `2` hiệu ứng bất lợi + HoT `6% MaxHP / 2s` (`6s`) · `CD 40s` |
| `recipe_thua_khi_am` | **Thừa Khí Ẩm** (`thua_khi_am`) | `combat_mp` | `10` | `8` / `25` | `+55` | `cam_thao ×2`, `duong_quy ×2` | `2` | Hồi ngay **`80 MP + 20% MaxMP`** · `CD 12s` |
| `recipe_sinh_mach_dan` | **Sinh Mạch Đan** (`sinh_mach_dan`) | `combat_mp` | `45` | `10` / `65` | `+90` | `cam_thao ×3`, `phuc_linh ×2`, `dan_sam ×1` | `2` | Hồi ngay **`160 MP + 35% MaxMP`** + hồi `+6 MP/s` trong `8s` · `CD 18s` |
| `recipe_dai_hoan_dan` | **Đại Hoàn Đan** (`dai_hoan_dan`) | `combat_mp` | `105` | `15` / `180` | `+155` | `hoang_tinh ×2`, `nhan_sam ×2`, `phuc_linh ×2` | `2` | Hồi ngay **`50% MaxMP + 30% MaxHP`** + giảm `-10%` tiêu hao MP (`<= 50%` trần) trong `10s` · `CD 28s` |
| `recipe_thien_linh_nguyen_duong_dan` | **Thiên Linh Nguyên Dương Đan** (`thien_linh_nguyen_duong_dan`) | `combat_mp` | `160` | `18` / `340` | `+210` | `dong_trung_ha_thao ×2`, `nhan_sam ×2`, `linh_chi ×1` | `1` | Hồi ngay **`80% MaxMP`** + hồi `+14 MP/s` & `+12%` Sát Thương Nội Công trong `10s` · `CD 38s` |

### 4.2. Nhóm Đan Giải Độc & Cường Hóa Tạm Thời Trong Trận (`detox_buff` — `4` Công Thức)
- **Được phép dùng trong chiến đấu.** Toàn bộ chỉ số cường hóa tạm nằm ở **Tầng 3 (`statLayer: 3`, Ch. #10)** nên được phép vượt trần Cảnh Giới (`60/120/200/300`) trong suốt thời gian hiệu lực và **không bao giờ lưu vào Save**.

| Công Thức (`id`) | Tên Thành Phẩm | Yêu Cầu `y_thuat` | `Hoạt Lực` / Bạc | EXP `y_thuat` | Nguyên Liệu Thực Tế | SL | Hiệu Ứng Giải Độc / Buff Tầng 3 & Hồi Chiêu |
|---|---|---:|---:|---:|---|---:|---|
| `recipe_thanh_tam_giai_doc_dan` | **Thanh Tâm Giải Độc Đan** (`thanh_tam_giai_doc_dan`) | `20` | `9` / `45` | `+70` | `kim_ngan_hoa ×3`, `cam_thao ×2`, `phuc_linh ×1` | `2` | Thanh trừ **toàn bộ** Độc DoT & Giảm Hồi Máu; miễn nhiễm Độc + `+35%` Kháng Bất Lợi trong `12s` · `CD 22s` |
| `recipe_dai_luc_ho_cot_hoan` | **Đại Lực Hổ Cốt Hoàn** (`dai_luc_ho_cot_hoan`) | `55` | `12` / `95` | `+105` | `duong_quy ×2`, `tam_that ×2`, `dan_sam ×2`, `phu_tu ×1` | `2` | Tầng 3 (`45s`): **`+15 Tí Lực`**, `+12%` Ngoại Công, `+10%` Giảm Sát Thương Nhận · `CD 60s` |
| `recipe_ngung_than_tu_khi_dan` | **Ngưng Thần Tụ Khí Đan** (`ngung_than_tu_khi_dan`) | `100` | `14` / `140` | `+145` | `phuc_linh ×2`, `hoang_tinh ×2`, `ha_thu_o ×2`, `kim_ngan_hoa ×2` | `2` | Tầng 3 (`45s`): **`+18 Nội Lực`**, `+12%` Nội Công, `+8%` Bạo Kích, `+10%` Chính Xác · `CD 60s` |
| `recipe_tuyet_lien_bang_tam_dan` | **Tuyết Liên Băng Tâm Đan** (`tuyet_lien_bang_tam_dan`) | `150` | `18` / `300` | `+200` | `thien_son_tuyet_lien ×1`, `linh_chi ×1`, `kim_ngan_hoa ×3` | `1` | Thanh trừ mọi bất lợi + **Miễn Dịch Bất Lợi (`debuffImmune`) `8s`** + `+20%` Tổng Sát Thương & `+15%` Hiệu Lực Hồi Phục trong `30s` · `CD 65s` |

### 4.3. Nhóm Đan Bồi Bổ Lục Căn Vĩnh Viễn (`luc_can_elixir` — `6` Công Thức, Trần Trọn Đời `0/12`)
- **Luật Trần Cứng (`UnitStatAssembler.ts` & `SixArtsHomesteadModule.ts`):**
  1. Toàn bộ 6 loại Đan Lục Căn Vĩnh Viễn dùng chung bộ đếm trọn đời **`permanentFoodStatGained` (`0/12` điểm tổng cộng cho cả đời nhân vật)** — chung ngân sách với thưởng chỉ số vĩnh viễn từ Mỹ Tửu (Tửu Nghệ). Khi đã đạt `12/12`, hệ thống từ chối tiêu thụ thêm (không tiêu mất viên đan!).
  2. Điểm cộng đi thẳng vào **Tầng 0 (`Layer0BaseStats`)** và bị **kẹp cứng trong Trần Con Tầng 0 của Cảnh Giới hiện tại (`16 / 32 / 54 / 80`)** — nếu chỉ số mục tiêu đang chạm trần Tầng 0, từ chối sử dụng để tránh lãng phí đan quý.
  3. **Bị khóa hoàn toàn trong chiến đấu (`usableInCombat: false`)** theo luật *in-combat stat/build lock* `v3.2` — chỉ uống ngoài trận.

| Công Thức (`id`) | Tên Thành Phẩm | Lục Căn Mục Tiêu | Yêu Cầu `y_thuat` | `Hoạt Lực` / Bạc | EXP `y_thuat` | Nguyên Liệu Thực Tế | Hiệu Ứng Vĩnh Viễn |
|---|---|---|---:|---:|---:|---|---|
| `recipe_man_luc_long_cot_dan` | **Man Lực Long Cốt Đan** (`man_luc_long_cot_dan`) | `tiLi` (Tí Lực) | `80` | `18` / `220` | `+160` | `tam_that ×3`, `dan_sam ×2`, `hoang_tinh ×2`, `phu_tu ×1` | **`+1 Tí Lực`** vĩnh viễn (trần chung `0/12`) |
| `recipe_tat_phong_khinh_than_dan` | **Tật Phong Khinh Thân Đan** (`tat_phong_khinh_than_dan`) | `shenFa` (Thân Pháp) | `80` | `18` / `220` | `+160` | `duong_quy ×3`, `ha_thu_o ×2`, `kim_ngan_hoa ×2`, `hoang_tinh ×1` | **`+1 Thân Pháp`** vĩnh viễn (trần chung `0/12`) |
| `recipe_thai_hu_can_cot_dan` | **Thái Hư Căn Cốt Đan** (`thai_hu_can_cot_dan`) | `genGu` (Căn Cốt) | `110` | `20` / `280` | `+185` | `linh_chi ×1`, `ha_thu_o ×2`, `hoang_tinh ×2`, `phuc_linh ×2` | **`+1 Căn Cốt`** vĩnh viễn (trần chung `0/12`) |
| `recipe_uyen_hai_noi_tuc_dan` | **Uyên Hải Nội Tức Đan** (`uyen_hai_noi_tuc_dan`) | `neiLi` (Nội Lực) | `110` | `20` / `280` | `+185` | `nhan_sam ×2`, `dong_trung_ha_thao ×1`, `phuc_linh ×2`, `cam_thao ×3` | **`+1 Nội Lực`** vĩnh viễn (trần chung `0/12`) |
| `recipe_minh_tam_kien_tinh_dan` | **Minh Tâm Kiến Tính Đan** (`minh_tam_kien_tinh_dan`) | `zhiJue` (Trực Giác) | `135` | `22` / `350` | `+210` | `thien_son_tuyet_lien ×1`, `nhan_sam ×1`, `dan_sam ×2`, `kim_ngan_hoa ×2` | **`+1 Trực Giác`** vĩnh viễn (trần chung `0/12`) |
| `recipe_pha_vong_vo_tran_dan` | **Phá Vọng Vô Trần Đan** (`pha_vong_vo_tran_dan`) | `jingJue` (Cảnh Giác) | `135` | `22` / `350` | `+210` | `thien_son_tuyet_lien ×1`, `linh_chi ×1`, `dong_trung_ha_thao ×1`, `phuc_linh ×2` | **`+1 Cảnh Giác`** vĩnh viễn (trần chung `0/12`) |

### 4.4. Liên Kết Bồi Dưỡng Kỳ Kinh Bát Mạch (`tinh_hoa_bao_the` — Ch. #06)
Vật phẩm thăng bậc Bát Mạch `tinh_hoa_bao_the` (Ch. #06 & Ch. #14) không còn dùng `thao_moc_nen` / `co_duoc_lieu` cũ; khi triển khai ở xưởng `Y Thuật` sẽ dùng trực tiếp nhóm dược thảo thực tế tương ứng từng bậc Cảnh Giới (`cam_thao + duong_quy` Bậc 1 → `phuc_linh + dan_sam` Bậc 2 → `hoang_tinh + nhan_sam` Bậc 3 → `linh_chi + dong_trung_ha_thao` Bậc 4).

---

## 5. Độc Thất (`Độc Thuật`, `0..200`) — `6` Công Thức Độc Dược Thực Chiến

Toàn bộ công thức `Độc Thuật` được tinh luyện tại **Độc Thất Vân Tê Đảo (`art_doc_thuat`)** hoặc **Độc Phường** tại Ô Nham Biên Trấn / các Thành Trấn (`2.8s` animation, trừ `Hoạt Lực` + độc thảo + Bạc duy nhất khi hoàn tất). Thành phẩm sử dụng trực tiếp trong chiến đấu 60Hz theo 2 cơ chế giao độc:
1. **Tẩm Binh Khí (`blade_coating`):** Bôi độc cao lên binh khí hiện đang cầm (`45s–55s`). Mọi đòn đánh thường `[1]` & võ kỹ vũ khí trúng địch sẽ kích hoạt độc DoT + debuff (`ICD 1.0s`), chỉ tồn tại 1 lớp tẩm độc tại một thời điểm (bôi mới ghi đè cũ).
2. **Ném Độc Bình / Phóng Độc Phấn (`throwable_venom`):** Ném bình/tán độc tới vị trí mục tiêu 3D (`tầm 6.5m–7.5m`, `bán kính AoE 2.2m–3.2m`), lập tức gây DoT và trạng thái bất lợi diện rộng.

- **Đồng Bộ Đường Ống 60Hz (`WorldTimedStatusSystem.ts` & Ch. #10):**
  - Mọi độc DoT mang Thiên Hướng **`du` (Độc)** — không có hệ nghịch cực (`+0.42` cộng hưởng với mọi Thiên Hướng khác theo Ma trận Ch. #10) và tick mỗi `0.5s` (`DOT_TICK_INTERVAL_SEC = 0.5`), tỷ lệ thuận theo `doc_thuat` score & `pianxiang.du`.
  - Mọi giá trị khống chế mềm tuân thủ nghiêm ngặt **trần cứng của `WorldTimedStatusSystem`**: `slowFraction <= 0.40` (PvE) / `0.35` (PvP), `healCutFraction <= 0.45`, `armorShredFraction <= 0.25`, `attackSlowFraction <= 0.40`, và `finalTickStaggerSec` tôn trọng miễn khựng của Boss (`isBoss`).
- **Cách Ly Môn Phái (`Rule A13`):** Cả `6` công thức Độc Thuật cơ bản đều mở tự do cho mọi người chơi (kể cả Vô Môn Vô Phái / Solo). Mọi đặc quyền cộng thêm của **Ngũ Độc Giáo** (chưa mở ở `v3.2`) chỉ được phép bơm qua narrow ports của `MartialSectKit` (`professionSynergyHook`, `combatGaugeHook`) — lõi `Độc Thất` có **0** nhánh `if (sectId === 'ngu_doc')`.

| Công Thức (`id`) | Tên Thành Phẩm | Dạng Dùng | Yêu Cầu `doc_thuat` | `Hoạt Lực` / Bạc | EXP `doc_thuat` | Nguyên Liệu Thực Tế | SL | Hiệu Ứng Chiến Đấu 60Hz (`pianxiang: 'du'`) |
|---|---|---|---:|---:|---:|---|---:|---|
| `recipe_o_dau_thoi_cot_cao` | **Ô Đầu Thôi Cốt Cao** (`o_dau_thoi_cot_cao`) | Tẩm Binh Khí (`blade_coating`) | `0` | `9` / `35` | `+60` | `phu_tu ×3`, `cam_thao ×1` | `2` | Tẩm `45s` (`ICD 1s`): DoT `0.18×Might/s` (`6s`, max `3` tầng) + Chậm di chuyển `15%` (`4s`) · `CD 25s` |
| `recipe_ban_bo_thanh_doc` | **Bán Bộ Thanh Độc** (`ban_bo_thanh_doc`) | Ném Độc (`throwable_venom`) | `40` | `11` / `75` | `+95` | `o_dau ×2`, `phu_tu ×2`, `tam_that ×1` | `2` | Tầm `6.5m`, AoE `2.2m`: DoT `0.28×Might/s` (`8s`, max `3` tầng) + Giảm Hồi Máu `30%` (`8s`) + Chậm `25%` (`6s`) · `CD 20s` |
| `recipe_thap_huong_nhuoc_can_tan` | **Thập Hương Nhược Cân Tán** (`thap_huong_nhuoc_can_tan`) | Ném Độc (`throwable_venom`) | `85` | `14` / `145` | `+145` | `doan_truong_thao ×2`, `o_dau ×2`, `kim_ngan_hoa ×2` | `2` | Tầm `7.0m`, AoE `3.0m`: Giảm Tốc Đánh `35%` + Chậm `30%` + Xuyên Giáp `20%` (`8s`) + DoT `0.22×Might/s` (max `2` tầng) · `CD 28s` |
| `recipe_hac_ngoc_doan_truong_doc` | **Hắc Ngọc Đoạn Trường Độc** (`hac_ngoc_doan_truong_doc`) | Tẩm Binh Khí (`blade_coating`) | `110` | `16` / `190` | `+170` | `doan_truong_thao ×3`, `o_dau ×2`, `ha_thu_o ×1` | `2` | Tẩm `50s` (`ICD 1s`): DoT nặng `0.40×Might/s` (`8s`, max `5` tầng) + Giảm Hồi Máu `40%` (`8s`) + Xuyên Giáp `22%` (`6s`) · `CD 35s` |
| `recipe_man_da_la_me_hon_cao` | **Mạn Đà La Mê Hồn Cao** (`man_da_la_me_hon_cao`) | Tẩm Binh Khí (`blade_coating`) | `145` | `18` / `290` | `+205` | `man_da_la ×2`, `doan_truong_thao ×1`, `dan_sam ×2` | `2` | Tẩm `55s` (`ICD 1s`): DoT `0.45×Might/s` (`8s`, max `4` tầng) + Giảm Tốc Đánh `36%` + Chậm `32%` (`6s`) · `CD 40s` |
| `recipe_tam_tieu_tieu_dao_tan` | **Tam Tiếu Tiêu Dao Tán** (`tam_tieu_tieu_dao_tan`) | Ném Độc (`throwable_venom`) | `170` | `22` / `390` | `+240` | `man_da_la ×2`, `doan_truong_thao ×2`, `phu_tu ×2`, `linh_chi ×1` | `1` | Tầm `7.5m`, AoE `3.2m`: Độc phát 3 nhịp (`6s`, `0.52×Might/s`, max `3` tầng) + Giảm Tốc Đánh `38%` + Giảm Hồi Máu `45%` + Khựng `0.65s` ở nhịp 3 (trừ Boss) · `CD 45s` |

---

## 6. Luật Kinh Nghiệm Nghề (`Y Thuật` & `Độc Thuật`), Kinh Tế & Hợp Đồng Dữ Liệu

### 6.1. Luật Bất Biến Về Kinh Nghiệm Nghề (`v3.2 Profession EXP Law`)
1. **`Y Thuật` và `Độc Thuật` (`0..200`, `100 EXP = +1 điểm` trong `SixArtsSystem.ts`) CHỈ được cộng EXP khi bào chế ra vật phẩm thật tại `Lò Đan` hoặc `Độc Thất`** — bắt buộc đồng thời tiêu hao đủ thảo dược thật trong `StorageBag`, phí Bạc và trừ **`Hoạt Lực`** tại thời điểm hoàn tất (`status === 'awarded'`).
2. **Cấm tuyệt đối nút "Luyện nghề không nguyên liệu" / nút cày EXP ảo:** Gỡ bỏ hoàn toàn hành vi bấm điểm neo `art_y_thuat` / `art_doc_thuat` chỉ để trừ `15 Hoạt Lực` rồi nhận thẳng `+100 EXP` không cần thảo dược và không tạo ra viên thuốc nào.
3. **Luật Hủy / Thất Bại An Toàn (WWM):** Nếu người chơi hủy giữa animation `2.6–2.8s` hoặc thiếu nguyên liệu / đầy túi (`StorageBag` 100 ô), hệ thống trừ **`0 Hoạt Lực`**, **`0 thảo dược`**, **`0 Bạc`** và cấp **`0 EXP`**.
4. **Cộng Hưởng Hợp Lệ:**
   - Thiên Phú `#21 — Lục Nghệ Đa Tài` (`hasDaTaiTalent`): nhân **`×1.20`** EXP khi bào chế nếu có `>= 2` Lục Nghệ đạt `>= 20` điểm.
   - Đạt các mốc điểm tối đa Lục Nghệ **`30 / 60 / 90 / 120`** tự động mở khóa **`4` Quyển Tâm Pháp Ẩn Sĩ** (`Ngư – Tiều – Canh – Độc`, `syncHermitScrollsBySixArtsProgress`).
   - Điểm `y_thuat` (`0..200`) cộng trực tiếp vào hiệu suất **Trị Liệu (`DoAddHpByNeiliYishu`)** và hệ số sản lượng `1.00×..1.60×`; điểm `doc_thuat` (`0..200`) cộng trực tiếp vào uy lực **Độc** và hiệu suất chế độc.

### 6.2. Kinh Tế, Giao Dịch & Phân Ngăn `StorageBag`
- **Phân ngăn túi đồ (`InventoryBagCatalog.ts`):**
  - `16` thảo dược (`cam_thao .. man_da_la`) & `16` hạt/mầm giống (`seed_cam_thao .. seed_man_da_la`) nằm tại tab **`Nguyên Liệu` (`tab: 'materials'`, `category: 'herb'`)**, xếp chồng `1,000/ô`.
  - `24` thành phẩm đan dược & độc dược nằm tại tab **`Đan Dược` (`tab: 'pills'`, `category: 'pill'`)**, xếp chồng `1,000/ô`.
- **Chợ Ký Gửi & Chống Lạm Phát:**
  - Mọi thảo dược thô, hạt giống, đan hồi phục, đan buff, đan Lục Căn và độc dược do người chơi tự bào chế đều **giao dịch tự do trên `Chợ Ký Gửi` online** (thuế `10%`, cọc `2%`, khóa trong chế độ Guest; phần thảo dược trồng từ Vườn Dược đi qua hạn mức xuất khẩu ngày `homesteadExportQuota = 1,500 Bạc/ngày` UTC).
  - Các biến thể quà môn phái gắn tiền tố `bound_*` (như `bound_cuu_hoa_ngoc_lo_hoan`) giữ nguyên cờ `isBound: true`, bị chặn ký gửi ở cả Core lẫn Supabase SQL RPC.
  - Bán thảo dược/đan dược cho Thương Hội NPC luôn đi qua `SilverLedger` và tuân thủ khóa bất biến `NPC_sell_price <= 0.50 * NPC_buy_price`.

### 6.3. Hợp Đồng Dữ Liệu Máy Đọc & Sinh Icon
- Danh mục JSON chuẩn hóa phục vụ sinh icon thực vật học và nhập vào catalog TypeScript (`Stage 2`) được xuất tại `ported_herbs_recipes.json` (gồm đúng `16` bản ghi `herbs[]` kèm `botanicalVisualPrompt` + `iconPath: "/assets/ui/wuxia-ui/icons/herbs/<id>.png"`, và `24` bản ghi `recipes[]` với đầy đủ payload `effect` cho 5 nhóm `'combat_heal' | 'combat_mp' | 'detox_buff' | 'luc_can_elixir' | 'combat_poison'`).
