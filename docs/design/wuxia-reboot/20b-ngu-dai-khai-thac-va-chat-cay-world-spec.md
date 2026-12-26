# Chương #20B — Đặc Tả Chính Thức & Rulings: Ngũ Đại Khai Thác (Câu Cá · Vườn Thuốc · Khai Khoáng · Canh Nông Rượu · Đốn Cây World 3D) (`v3.7 — CHỐT CHÍNH THỨC`)

- **Phiên bản:** `v3.7` (`2026-12-26`) — **ĐÃ KHÓA TOÀN DIỆN (`24/24` Rulings qua 6 phiên Grill-Me)**.
- **Liên chương:** [14 — Lục Nghệ & Kinh Tế](./14-professions-production-market.md), [14A — 16 Thảo Dược](./14a-herbs-planting-alchemy-poison.md), [20A — Đặc Tả Chuẩn Minigame Lục Nghệ](./20a-luc-nghe-san-xuat-minigame-spec.md).

---

## 1. Bảng Tổng Hợp Ngũ Đại Khai Thác (`v3.7` Canonical Matrix)

| # | Nghề Khai Thác | Không gian & Bàn chơi | Hiệu ứng Bắt Đầu / Camera | Hoạt Lực & Giới hạn | Đầu ra & Sản lượng Chuẩn (`10 HL`) |
|---:|---|---|---|---|---|
| **1** | **Câu Cá** (`art_cau_ca` + World Docks) | Dự Tiên Đảo + **Bến Câu định danh** & **Đầm Linh Ngư** (`+X/-X >= 3.2m`) | **Zoom Camera cận cảnh khóa nhân vật** + **Bảng HUD Phải** (Ống câu + Có thể nhận + Đã nhận) | **`10 HL`** / lần trúng (`0 HL` khi trượt/hủy); Bến thường `0 CD`, Đầm Linh Ngư hồi **`90–120s`** | **`1–2` con cá lớn / lượt** nhưng **tăng gấp đôi (`x2`) giá Bạc & hồi HP/Tâm Tình**; phân trọng số vùng + kỳ vật `han_thiet` / `thanh_ngoc_tuy` khi `Perfect` |
| **2** | **Vườn Thuốc** (`art_trong_duoc`) | Dự Tiên Đảo (**2 khu**: `Linh Dược` & `Độc Thảo`); bàn **`5 x 4` (`20` lá = `10` cặp)** | Bấm **Bắt Đầu** -> **1 chồng bài ở giữa bàn chia bay tỏa về `20` ô**; 1 nền thẻ riêng + 1 art thuốc | **`10 HL`** / lần thắng (`0 HL` khi hủy/thua), **`6 lượt/ngày` (UTC)** | Mở 100% 16 thảo dược từ cấp 0 (`42:28:16:10:4` Trắng->Cam, `+75%` hiếm ở `200` Y/Độc); nhận `10` cây khớp cặp + thưởng hạng `Good (+2)` / `Perfect (+4)` |
| **3** | **Khai Khoáng** (`art_khai_khoang` + Mỏ `metal`) | Dự Tiên Đảo + Mỏ `metal` Overworld; bàn **`8 x 6` (`48` ô)** | Bấm **Bắt Đầu** -> **`48` khoáng thạch rơi random lệch nhịp từ trên xuống**; 1 nền ô đá riêng + 1 art khoáng | **`10 HL`** / lần hoàn thành (`0 HL` khi hủy), **`6 lượt/ngày` (UTC)** | **Tách sạch `go_tho` & `go_than`**; giữ `than_cui`, bù `tho_tinh` & `doan_bao_thach` + cơ hội nhỏ 6 Khoáng Quý khi nổ Tâm Mạch / `Perfect`; mở xác suất scale `cong_tuong` |
| **4** | **Canh Nông Rượu** (`art_canh_nong` — **MỚI #13**) | Trạm mới **Điền Trang (`art_canh_nong`)** trên Dự Tiên Đảo (**2 khu**: `Tửu Lương` & `Tang Tơ`); bàn **`7 x 5` (`35` ô)** | Bấm **Bắt Đầu** -> **`35` ô đất nảy mầm chín rộ theo làn gió**; kéo 1 vệt liềm nối chuỗi `3–8+` ô cùng loại liền kề (`Link-3+`) | **`10 HL`** / lần thắng (`0 HL` khi hủy/thua), **`6 lượt/ngày` (UTC) riêng** | Khu Tửu Lương (`cao_luong`, `gao_nep`, `nong_san_luong`, `thanh_mai` scale `tuu_nghe`) & Khu Tang Tơ (`to_tam`, `lua_tuyet`, hiếm `to_bang_tam` khi `Perfect` scale `cong_tuong`), `8–14` đơn vị/ván |
| **5** | **Đốn Cây World 3D** (`World Tree Chopping` — **MỚI**) | **100% cây có sẵn trên World** (Thân Gỗ & Tre Trúc vùng đi bộ được, `0` thêm model cây 3D) | **Zoom Camera cận cảnh khóa nhân vật bổ rìu 3 nhát (`~1.8s`)** -> **làm mờ cây đi (`fade-out`)** + **Bảng HUD Phải** (Có thể nhận + Đã nhận) | **`10 HL` / cây** khi hạ cây (`0 HL` nếu bỏ dở); cây mờ hiện lại sau **`90–120s`** (chống kẹt) | Mỗi cây trả đẫm **`8–10 Gỗ Thô (`go_tho`)`** (cân xứng tuyệt đối với `10 HL`) |

---

## 2. Hiến Pháp Chung Cho Toàn Bộ 5 Nghề Khai Thác (`v3.7` Universal Laws)

### 2.1. Đồng Nhất Hoạt Lực (`10 HL`) & Ngang Giá Sản Lượng
- Mọi hành động khai thác thành công của cả 5 nghề đều tiêu tốn đúng **`10 Hoạt Lực`** (áp dụng luật WWM: hủy giữa chừng hoặc thất bại tốn **`0 Hoạt Lực`**).
- Sản lượng trả về được cân đối ngang giá trị kinh tế cho `10 HL`:
  - **Vườn Thuốc (`5x4`, 10 cặp):** `10` thảo dược gốc (từ 10 cặp lật trúng) + `+2` (`Good`) / `+4` (`Perfect`) = `10–14` thảo dược.
  - **Khai Khoáng (`8x6`):** `8–14` khoáng thạch/than lò tùy hạng & số lần nổ mạch, kèm cơ hội rơi 6 Khoáng Thạch Quý khi nổ Tâm Mạch / `Perfect`.
  - **Canh Nông (`7x5` Link-3+):** `8–14` nông sản rượu hoặc tơ lụa tùy tổng chuỗi liềm nối được & hạng `Pass / Good / Perfect`.
  - **Đốn Cây (`World 3D`):** **`8–10 Gỗ Thô (`go_tho`)`** mỗi cây đốn hạ.
  - **Câu Cá (`World 3D`):** Giữ **`1–2` con cá / lượt** để giữ cảm giác câu từng con cá thật, nhưng **nhân đôi (`x2`) toàn bộ giá Bạc bán ra (`sellSilver`) và chỉ số hồi HP / Tâm Tình (`hpRecovery`, `moodRecovery`) của cả 5 loài cá** trong `ISLAND_FISH_CATALOG`.

### 2.2. Khuôn Mẫu UI Chuẩn `Khai Khoáng` (Trái Trình Diễn `X * Y` — Phải `Có Thể Nhận` & `Đã Nhận`)
1. **Với 3 Minigame Bàn Lưới (`Khai Khoáng 8x6`, `Vườn Thuốc 5x4`, `Canh Nông 7x5` trong `WuxiaMinigameShell` `960 x 620 px`, `layout="split"`):**
   - **Cột Trái (`642 x 492 px`):** Mở rộng lưới theo hình chữ nhật `X * Y` (`8x6`, `5x4`, `7x5`) để lấp đầy khoảng trống hai bên trái/phải (~`88%–95%` diện tích vùng trái).
   - **Cột Phải (`#sidebar` `272 px`):** Thống nhất cấu trúc 3 khối rõ ràng:
     1. Khối tiến độ ván (Lượt/Thời gian còn lại + Bậc hiện tại `Đạt / Tốt / Hoàn Mỹ` + Thanh tiến độ GPU `scaleX`).
     2. Khối **Có Thể Nhận** (danh sách icon vật phẩm có thể thu được ở khu/mỏ hiện tại).
     3. Khối **Đã Nhận** (bộ đếm trực tiếp số lượng từng loại vật phẩm/quặng/thảo dược/nông sản vừa ăn được ngay trong ván).
   - **Quy tắc "1 Tấm Nền Riêng + 1 Art Sản Phẩm" (Cấm 2–3 Khung Chồng Nhau):**
     - Mỗi loại ô (**Thẻ Dược**, **Ô Khoáng**, **Ô Ruộng**) chỉ dùng **1 tấm background riêng duy nhất** + đặt trực tiếp **icon art sản phẩm** lên trên.
     - Gỡ bỏ hoàn toàn các hộp nền đen con bọc quanh icon (`.mm3-tile-icon` background, `.gm2-card-icon` `#161c18` box) và gỡ bỏ các lớp khung viền wrapper lồng ghép dư thừa.
   - **Nhịp `Bấm Bắt Đầu -> Chuẩn Bị` (`Start -> Entrance Choreography`):**
     - **Khai Khoáng (`8x6`):** Bấm **Bắt Đầu** -> bàn trống, `48` viên khoáng thạch rơi lệch nhịp ngẫu nhiên (`random staggered drop`) từ trên xuống lấp đầy vị trí rồi mở tương tác.
     - **Vườn Thuốc (`5x4`):** Bấm **Bắt Đầu** -> `20` lá bài tụ thành **1 chồng bài ở chính giữa bàn**, sau đó **chia bài bay tỏa lần lượt (`deal fly-out`)** về đúng `20` ô trên lưới.
     - **Canh Nông (`7x5`):** Bấm **Bắt Đầu** -> `35` ô đất nảy mầm mọc rộ đợt bông lúa/cao lương/thanh mai/kén tằm theo làn sóng từ trái sang phải rồi mở quét liềm.

2. **Với 2 Nghề Tương Tác Trực Tiếp World 3D (`Câu Cá` & `Đốn Cây`):**
   - **Khung Cảnh Trái / Trung Tâm:** **Đổi góc Camera 3D zoom cận cảnh trực tiếp và khóa khung vào nhân vật** đang vung cần / bổ rìu trên thế giới sống (`CameraOrbitOverride` cận cảnh ~`14–16m`, trả mượt về `32.6m` khi kết thúc).
   - **Cột HUD Bên Phải (`272 px` đồng bộ mẫu Khai Khoáng):** Khi đang ở chế độ camera cận cảnh Câu Cá hoặc Đốn Cây, bên phải màn hình hiện **Bảng HUD Khai Thác** cùng ngôn ngữ thiết kế với cột phải Khai Khoáng:
     - Tiến độ hành động (Ống kéo cá / Tiến độ 3 nhát đốn cây).
     - Danh sách **Có Thể Nhận** (loài cá đặc sản vùng nước đó / Gỗ Thô của cây).
     - Danh sách **Đã Nhận** (số cá / số gỗ vừa thu được trong phiên).

### 2.3. Chuẩn Hóa Animation Nhân Vật Từ `Wandering Sword` (`E:\Games\Wandering Sword`)
- **Khai Khoáng (`art_khai_khoang`):** Giữ nguyên `PFB_TY_Hero_WaKuang` (bổ cuốc chim đào mỏ — đã hợp).
- **Vườn Thuốc (`art_trong_duoc`):** Giữ nguyên `PFB_TY_Hero_CaiYao` (vung liềm cắt cỏ thuốc — đã hợp).
- **Đốn Cây (`woodcut`):** Đối chiếu clip `PFB_TY_Hero_FaMu` đã có trong `hero_mortal_auth.sheet.json` cùng dữ liệu gốc trong `Wandering_Sword-WindowsNoEditor.pak` để đảm bảo 3 nhát bổ rìu đốn cây khớp tay, chân bám đất chuẩn xác.
- **Câu Cá (`art_cau_ca*`) & Canh Nông (`art_canh_nong`):** Quét trực tiếp kho sprite/anim trong `E:\Games\Wandering Sword\Wandering_Sword\Content\Paks\Wandering_Sword-WindowsNoEditor.pak` để kiểm tra, tinh chỉnh hoặc trích bổ sung đúng bộ animation Câu Cá (`DY_*`) và Nông Tác / Thu Gặt phù hợp nhất cho nhân vật.

---

## 3. Đặc Tả Chi Tiết Từng Nghề (`#1 -> #5`)

### 3.1. Nghề #1 — Câu Cá (`art_cau_ca` & Bến Câu Overworld)
- **Vị trí:** Dự Tiên Đảo + các **Bến Câu định danh** ven sông/hồ trên các bản đồ thế giới (mặt nước thoáng hướng Đông `+X` hoặc Tây `-X` `>= 3.2m`, khớp `ws3dOverworldFishingRig.ts`).
- **Luồng vào:** Bấm Bến Câu -> mở bảng Bến Câu (xem đặc sản vùng, ăn/bán cá, trạng thái Đầm Linh Ngư) -> bấm **Thả Cần** -> **Camera zoom cận cảnh khóa khung nhân vật & mặt nước** + hiện **Bảng HUD Phải** (Ống kéo cá + Có thể nhận + Đã nhận).
- **Hai hạng bến:**
  - *Bến Thường (`standard`):* `10 HL` khi câu trúng, câu liên tục `0 CD`.
  - *Đầm Linh Ngư (`spirit_shoal`):* Có VFX vòng sóng cá vàng 3D, `10 HL` khi câu trúng, hồi **`90–120s`**, đẩy mạnh tỷ lệ cá Lam/Tím và kỳ vật.
- **Kinh tế & Phần thưởng:** Giữ `1–2` con cá / lượt, **nhân đôi (`x2`) giá Bạc bán và lượng hồi HP / Tâm Tình** của cả 5 loài cá; phân trọng số đặc sản theo bản đồ + cơ hội nhỏ vớt `han_thiet` / `thanh_ngoc_tuy` khi đạt `Perfect`.

### 3.2. Nghề #2 — Vườn Thuốc (`art_trong_duoc` / `VuonDuocMatch2Modal`)
- **Hai khu thuần Dược:** `herb` (12 Linh Dược) và `poison` (4 Độc Thảo). Quota `6 lượt/ngày` (UTC), `10 HL`.
- **Xác suất mở 100% từ cấp 0:** Gỡ khóa `realmTier <= tier`; trọng số gốc **Trắng `42` : Lục `28` : Lam `16` : Tím `10` : Cam `4`**, nhân dần nhóm Lam/Tím/Cam tối đa **`+75%` ở `200` điểm** `y_thuat` / `doc_thuat`.
- **Bàn `5 x 4` (`20` lá = `10` cặp):**
  - Cả `10` cặp đều quay trọng số độc lập (`pickWeightedCandidate`).
  - **1 tấm background mặt thẻ riêng + 1 art thảo dược** (0 hộp đen con, 0 khung chồng khung).
  - **Hiệu ứng Bắt Đầu:** `20` lá xếp 1 chồng ở tâm bàn -> chia bài bay tỏa về `20` vị trí -> nhá xem nhanh -> úp xuống bắt đầu.
  - Cột phải hiển thị rõ **Có thể nhận** & **Đã nhận** (cập nhật trực tiếp mỗi khi lật khớp 1 cặp!).

### 3.3. Nghề #3 — Khai Khoáng (`art_khai_khoang` / `KhaiKhoangMatch3Modal` & Mỏ `metal`)
- **Thuần hóa Kim Thạch:** Xóa sạch `go_tho` & `go_than` khỏi Khai Khoáng; giữ `than_cui`; bù `tho_tinh` & `doan_bao_thach` + cơ hội nhỏ nổ **6 Khoáng Thạch Quý** (`han_thiet`, `xich_viem_dong`, `huyen_thiet_khoang`, `bich_lan_tinh`, `van_thiet_sa`, `thanh_ngoc_tuy`) khi `coreDetonations >= 1` / `Perfect`. Mở xác suất sớm scale theo `cong_tuong` (`0 -> 200`).
- **Dọn sạch `wuXingWorldNodes.ts`:** Mỏ `metal` Overworld chỉ rơi khoáng thạch; bụi thảo mộc `wood`/`water` chỉ rơi dược thảo (gỡ sạch `go_tho`).
- **Bàn `8 x 6` (`48` ô):**
  - Mở từ `6x6` lên **`8 cột x 6 hàng`** lấp kín bề ngang khung trái `642 x 492 px`.
  - **1 tấm background phiến đá riêng + 1 art khoáng thạch** (bỏ lớp khung `.mm3-board-frame` dư và hộp nền `.mm3-tile-icon`).
  - **Hiệu ứng Bắt Đầu:** Bấm Bắt Đầu -> `48` viên khoáng thạch rơi random lệch nhịp từ trên xuống lấp đầy bàn.
  - Cột phải hiển thị đầy đủ **Có thể nhận** & **Đã nhận**.

### 3.4. Nghề #4 — Canh Nông Rượu (`art_canh_nong` — Minigame Mới #13 "Ruộng Gặt Nối Liềm `7x5`")
- **Trạm độc lập:** `spotId: 'art_canh_nong'` (Điền Trang) trên Dự Tiên Đảo (`6 lượt/ngày` UTC riêng, `10 HL`).
- **Hai khu chọn trước khi vào ván:**
  - **Khu Tửu Lương (`wine_grain`):** `cao_luong`, `gao_nep`, `nong_san_luong`, `thanh_mai` (trọng số nâng nhẹ theo `tuu_nghe`).
  - **Khu Tang Tơ (`silk`):** `to_tam`, `lua_tuyet`, cơ hội nhỏ rơi kỳ vật `to_bang_tam` khi đạt `Perfect` (trọng số nâng nhẹ theo `cong_tuong`).
- **Bàn `7 x 5` (`35` ô) — Cơ chế "Nối Vệt Liềm `Link-3+`":**
  - **1 tấm background ô đất ruộng riêng + 1 art nông sản/kén tằm**.
  - **Hiệu ứng Bắt Đầu:** Bấm Bắt Đầu -> `35` ô đất nảy mầm mọc rộ bông chín theo làn sóng gió đồng.
  - **Tương tác (`~15–18s` hoặc theo số nhát liềm):** Giữ chuột kéo **1 đường liềm liên tục nối chuỗi `3–8+` ô nông sản CÙNG LOẠI liền kề** (8 hướng ngang/dọc/chéo) để cắt gặt một nhát đẫm kèm vệt sáng liềm trăng khuyết & hạt bay vào thúng; các ô vừa gặt mọc lứa mới lên ngay. Chuỗi nối càng dài (`5+`, `7+`) điểm Combo & sản lượng thưởng càng lớn!
  - Cột phải chuẩn mẫu Khai Khoáng: Tiến độ nhát liềm/điểm + **Có thể nhận** + **Đã nhận** trực tiếp theo từng nhát gặt.

### 3.5. Nghề #5 — Đốn Cây World 3D (`Ws3dChoppableTreeController`)
- **100% Cây hiện có trên World (`0` thêm model cây 3D):** Quét chỉ mục tất cả **Cây Thân Gỗ & Cụm Tre Trúc** sẵn có (`ws3dProtoActors` `isProtoMeshTrueFoliage && groundCoverClass === null` + `ws3dFoliage2d`) nằm trên vùng mặt đất nhân vật đi bộ tới được (hỗ trợ `protectedTreeIds` cho cây cốt truyện).
- **Camera Cận Cảnh + HUD Phải + Chặt 3 Nhát Làm Mờ Cây:**
  - Click thân cây hoặc đứng gần bấm `[E]` -> nhân vật áp sát, **Camera zoom cận cảnh khóa khung nhân vật & thân cây**, bên phải hiện **Bảng HUD Đốn Cây** (Tiến độ 3 nhát bổ + Có thể nhận `Gỗ Thô` + Đã nhận).
  - Nhân vật phát clip vung rìu (`PFB_TY_Hero_FaMu`) bổ **3 nhát (`~1.8s`)**, mỗi nhát rung nhẹ + tung lá rụng/dăm gỗ.
  - Nhát thứ 3 hoàn tất: trừ **`10 Hoạt Lực`**, nhận **`8–10 Gỗ Thô (`go_tho`)`**, **làm mờ cây đi mượt mà (`fade-out` về ẩn, 0 cần hoạt ảnh cây đổ)**, mở thông va chạm và tắt che khuất tán lá (`occluder`). Nếu người chơi di chuyển hủy trước nhát thứ 3 thì tốn `0 HL`.
- **Hồi phục `90–120s` & Chống Kẹt:** Sau `90–120s`, kiểm tra không có nhân vật đứng đè lên tâm gốc (`~0.85m`) rồi mới **làm mờ hiện cây trở lại (`fade-in`)** và khôi phục va chạm.

---

## 4. Lộ Trình 4 Đợt Triển Khai Kỹ Thuật (An Toàn, Gọn `~8–10` File/Đợt Kèm Unit Tests)

1. **Đợt 1 — Kiểm Toán Animation `Wandering Sword` + Chuẩn Hóa Khai Khoáng `8x6` & Vườn Thuốc `5x4`:**
   - Quét `Wandering_Sword-WindowsNoEditor.pak` xác nhận/trích đủ bộ clip chuẩn cho Đốn Cây (`FaMu`), Câu Cá (`DY_*`) và Canh Nông.
   - Nâng cấp `KhaiKhoangMatch3Engine` & `KhaiKhoangMatch3Modal` lên bàn **`8x6`**, tách sạch Gỗ, mở xác suất khoáng theo `cong_tuong`, thiết kế **1 tấm nền ô đá riêng + 1 art**, thêm nhịp **Bấm Bắt Đầu -> `48` khoáng thạch rơi random lấp bàn**, hoàn thiện cột phải **Có thể nhận & Đã nhận**.
   - Nâng cấp `VuonDuocMatch2Engine` & `VuonDuocMatch2Modal` lên bàn **`5x4` (`20` lá)**, 2 khu thuần Dược, mở 100% thảo dược (`42:28:16:10:4`), thiết kế **1 tấm nền thẻ bài dược riêng + 1 art**, thêm nhịp **Bấm Bắt Đầu -> 1 chồng bài ở giữa chia bay tỏa về `20` ô**, hoàn thiện cột phải **Có thể nhận & Đã nhận**.
   - Dọn sạch chuyên biệt hóa `wuXingWorldNodes.ts` + cập nhật unit tests Đợt 1.

2. **Đợt 2 — Trạm Điền Trang (`art_canh_nong`) & Minigame #13 "Ruộng Gặt Nối Liềm `7x5`":**
   - Xây dựng `CanhNongLinkEngine.ts` (bàn `7x5`, nối vệt liềm 8 hướng `Link-3+`, 2 khu `Tửu Lương` & `Tang Tơ`, `10 HL`, `6 lượt/ngày` riêng), tấm nền ô đất riêng + art nông sản, nhịp **Bấm Bắt Đầu -> mầm mọc chín rộ**, vệt liềm Canvas FX, cột phải **Có thể nhận & Đã nhận**, tích hợp `art_canh_nong` lên Dự Tiên Đảo + unit tests Đợt 2.

3. **Đợt 3 — Mở Rộng Câu Cá Overworld, Đầm Linh Ngư, Giá Trị Cá `x2` & Camera Cận Cảnh + HUD Phải:**
   - Nhân đôi (`x2`) giá Bạc & hồi HP/Tâm Tình của 5 loài cá cho xứng `10 HL`; phân vùng trọng số cá đặc sản theo map + kỳ vật `han_thiet` / `thanh_ngoc_tuy` khi `Perfect`.
   - Thêm các Bến Câu định danh & Đầm Linh Ngư (`90–120s` + VFX sóng vàng) ngoài Overworld, kết nối **Camera zoom cận cảnh khóa khung nhân vật câu** + **Bảng HUD Cột Phải (Ống câu + Có thể nhận + Đã nhận)** + unit tests Đợt 3.

4. **Đợt 4 — Refactor Đốn Cây World 3D (`Ws3dChoppableTreeController` — Cây Có Sẵn Mờ Dần + Camera Cận Cảnh + HUD Phải):**
   - Xây dựng chỉ mục cây có sẵn trên World (`isProtoMeshTrueFoliage && groundCoverClass === null` trong vùng walkable), luồng click/phím `[E]` -> **Camera zoom cận cảnh khóa khung nhân vật bổ rìu 3 nhát (`FaMu`, `~1.8s`)** + **Bảng HUD Cột Phải (Tiến độ + Có thể nhận + Đã nhận)**.
   - Xử lý **làm mờ cây (`fade-out`)** trên `InstancedMesh` / `foliage2d` (`0` thêm model cây 3D, `0` cây đổ), trừ `10 HL` nhận `8–10 go_tho`, hồi `fade-in` sau `90–120s` có chống kẹt + unit tests & Kiểm toán chức năng sâu toàn bộ 5 nghề khai thác.
