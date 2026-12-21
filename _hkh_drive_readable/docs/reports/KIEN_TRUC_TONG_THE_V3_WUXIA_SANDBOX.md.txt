# KIẾN TRÚC TỔNG THỂ `WUXIA SANDBOX v3.0` — `Hiệp Khách Hành`

> **Vai trò tài liệu:** Bản thiết kế tổng hợp cấp kiến trúc sau khi hợp nhất bộ kiểm toán mã nguồn thật ([BAO_CAO_KIEM_TOAN_CODE_THUC_TE_VA_DINH_HUONG.md](./BAO_CAO_KIEM_TOAN_CODE_THUC_TE_VA_DINH_HUONG.md)), đề xuất Solo-First kiểu *Where Winds Meet* ([DE_XUAT_KIEN_TRUC_OFFLINE_ONLINE_WWM.md](./DE_XUAT_KIEN_TRUC_OFFLINE_ONLINE_WWM.md)) và toàn bộ quyết định bạn đã chốt:
> **Dưỡng Thành (*Tale of Wuxia*) + Tâm Pháp / Võ Kỹ Tự Do (*《下一站江湖Ⅰ》* / *Giang Hồ Truyện*) + Gia Viên Hưu Nhàn 3D + Solo-First & Online *Where Winds Meet*.**
>
> *(Tài liệu này dùng làm kim chỉ nam trước khi cập nhật bộ `docs/design/wuxia-reboot/` và giao việc theo từng mảng cho [HO_SO_20_OWNER_AGENTS.md](./HO_SO_20_OWNER_AGENTS.md). Chưa sửa bất kỳ file code sản phẩm nào.)*

---

## Phần 1 — Bảng Chốt Quyết Định Thiết Kế `v3.0` (Single Source of Truth Mới)

| Trụ Cột | Quyết Định Đã Khóa | Thay Đổi Lớn So Với Kiến Trúc `v2.x` Hiện Tại |
|---|---|---|
| **1. Online / Offline (`1.A` — WWM)** | **Solo-First + Cloud Save Supabase (CAS + WAL).** Mặc định `WorldMode = 'solo'` chạy 100% cục bộ như game Offline; chuyển `online_hub` tại Thành Trấn/Sơn Môn hoặc `coop_instance` khi đi Phó Bản 3p / Tỷ Thí 1v1 / Opt-in Bounty Invasion. | **Bỏ yêu cầu Dedicated VPS `20Hz–60Hz` ở Giai đoạn 1–2.** Thêm tính năng WWM bất đồng bộ (`world_signposts`, Ảnh Thân, Trợ Chiến AI). |
| **2. Trục Thuộc Tính (`1` — Bỏ Ngũ Hành)** | **Xóa hoàn toàn Ngũ Hành (`Kim/Mộc/Thủy/Hỏa/Thổ`).** Dùng **duy nhất 1 trục thuần Võ Hiệp: Lục Nội Tức** — `Cương (刚) · Nhu (柔) · Dương (阳) · Âm (阴) · Độc (毒) · Điều Hòa (调和)`. | Quét code thật xác nhận **`91` file prod trong `src/`** đang dùng `ELEMENTS` / `WuXing` cần quy đổi sạch sang Lục Nội Tức (`internalNature.ts`). |
| **3. Tâm Pháp & Võ Kỹ (*Giang Hồ Truyện*)** | **1 Chủ Tâm Pháp (`100%` chỉ số + Công Thể + Offline + Quán Thông) + `1..4` Phụ Tâm Pháp mở theo Cảnh Giới (`~33%` chỉ số + Đặc Kỹ + điểm Nội Tức).** Mỗi cuốn Tâm Pháp mở khóa lẻ từng **Võ Kỹ rời** (`[1] Auto`, `[2] W`, `[3] E Thân Pháp`, `[4] R Tuyệt Kỹ`, `[Q] Đỡ Đòn`). | **Xóa "hộp cứng 4 chiêu"** (`skills.length(4)` ở `progression.ts:168`). Tự do ghép Võ Kỹ **trong đúng loại Vũ Khí đang cầm**; tự do ghép Tâm Pháp với **Bộ Quy Tắc Thưởng / Phạt / Dung Hợp / Tẩu Hỏa**. |
| **4. Khóa Vũ Khí Nghiêm Ngặt (`3`)** | **Không được sử dụng kỹ năng nếu mang sai loại vũ khí** *(giữ nguyên thiết kế cũ)*. | Bảo toàn 100% độ chuẩn xác animation 3D Cổ Long 1:1 (`ws3dActorLayer.ts`); riêng **Thân Pháp `[3] E`**, **Đỡ Đòn `[Q]`** và chiêu Quyền/Chưởng/Nội Công gắn nhãn đa vũ khí theo quy chuẩn rõ ràng. |
| **5. Dưỡng Thành (*Tale of Wuxia*) + Gia Viên Tách Quỹ (`2.B`)** | **Quỹ 1 (`ClaimResourcePool 24h`):** Dưỡng Thành Ngày (*6 Cơ Bản Công, 6 Luyện Nghệ, Nhàn Du kết giao NPC*) + Mở rương Phó Bản / Boss / Sát Thủ.<br>**Quỹ 2 (Gia Viên 3D — Tách riêng):** Đồng hồ chín tự nhiên + lượt chăm sóc ngày riêng (*Trồng rau/dược, Ao cá/câu cá, Tằm/gia cầm, Bếp/ủ rượu*). | Cho phép mạnh lên qua con đường **Hưu Nhàn phi chiến đấu** (tăng vĩnh viễn Cơ Bản Công/Cảm Ngộ, mở **Tâm Pháp Ẩn Sĩ `Ngư – Tiều – Canh – Độc`**, bán đặc sản Chợ Ký Gửi) mà không bị tranh Thể Lực đi đánh Boss. |
| **6. 5 Nghề Bách Nghệ & Tiêu Xa PvP (`2`, `3`)** | **Tách 5 Nghề khỏi Ô Tâm Pháp 3**, bỏ nhãn Ngũ Hành và bỏ cooldown đổi nghề 1 tuần (vận hành song song `Lv 1..15`).<br>**Tiêu Thường Solo** (đánh Sơn Tặc AI, `0` PK) tách riêng **Tiêu Hoàng Gia / Bật Cờ (`+25%` Bạc)** cho phép **Opt-in Bounty Invasion 1v1** (giữ Phạt Mức A). | Ô Tâm Pháp 3 biến thành hệ **Chủ + Phụ Tâm Pháp *Giang Hồ Truyện***; 5 Nghề chuyển thành bảng **Bách Nghệ Tự Do** tự cung tự cấp ở Solo Mode (kèm Thương Hội NPC cân bằng). |

---

## Phần 2 — Kiến Trúc `Lục Nội Tức` (`internalNature.ts`) Thay Thế Toàn Bộ Ngũ Hành (`91` File Prod)

### 2.1. Định Nghĩa 6 Nội Tức Võ Hiệp & Cặp Đối Cực

Thay cho [element.ts](file:///e:/HiepKhachHanh/src/core/foundation/element.ts) (`metal/wood/water/fire/earth`), tạo primitive duy nhất **`INTERNAL_NATURES`**:

| Mã Hệ (`NatureId`) | Tên Võ Hiệp | Cực Đối Nghịch | Bản Chất Thực Chiến |
|---|---|---|---|
| `gang` | **Cương (刚)** | `rou` (Nhu) | Phá giáp, bạo kích, bùng nổ sát thương trực diện, xung kích mạnh. |
| `rou` | **Nhu (柔)** | `gang` (Cương) | Né tránh, tá lực giảm thương, đỡ đòn & phản kích, dẻo dai kéo dài. |
| `yang` | **Dương (阳)** | `yin` (Âm) | Hộ thể chân khí (`Ward`), hồi sinh lực/nội lực, phản chấn, đốt nội thương, khắc chế Âm & Độc. |
| `yin` | **Âm (阴)** | `yang` (Dương) | Khống chế (đóng băng/trì hoãn), liên kích mượt, hút nội lực, đòn xuyên/chính xác cao. |
| `du` | **Độc (毒)** | *Bách đáp* *(bị `yang` khắc giải)* | Rút máu cộng dồn (DoT), giảm hiệu quả hồi máu (`Trì Thương`), khuếch đại trạng thái xấu khi đi cùng `Âm` hoặc `Dương`. |
| `diaohe` | **Điều Hòa (调和)** | *Hóa giải đối cực* | Âm dương cân bằng, hồi khí ổn định, xóa phạt xung đột và mở dung hợp Thái Cực / Cương Nhu Tịnh Tế. |

### 2.2. Nâng Cấp 10 Phản Ứng Ngũ Hành $\rightarrow$ **8 Phản Ứng Nội Kình** (Tái Sử Dụng Engine `RealtimeReactionAdapter.ts`)

Không bỏ đi engine phản ứng xịn đang có trong `src/core/reaction/` — chỉ thay dữ liệu từ Ngũ Hành sang **Nội Kình Võ Hiệp**:

1. **5 Phản Ứng Cộng Hưởng / Tương Hợp (Dựng thế công kép):**
   - `Cương + Dương` $\rightarrow$ **Liệt Dương Phá Giáp:** Cộng stack phá giáp + nổ sát thương ngoại/nội tức thì.
   - `Âm + Nhu` $\rightarrow$ **Hàn Lưu Khóa Mạch:** Làm chậm tốc độ di chuyển/xuất chiêu + kéo dài khống chế.
   - `Độc + Âm` $\rightarrow$ **U Minh Phệ Hồn:** Tăng mạnh sát thương DoT Độc + rút Nội Lực mục tiêu.
   - `Độc + Dương` $\rightarrow$ **Hỏa Độc Công Tâm:** Kích nổ tức thì tầng Độc tồn đọng thành sát thương nội bạo phát.
   - `Cương + Nhu` *(chỉ kích khi có Điều Hòa hoặc chuyển nhịp chiêu)* $\rightarrow$ **Ám Kình Nội Thương:** Xuyên Hộ Thể (`Ward`/`Armor`), dội nội thương trễ.
2. **3 Phản Ứng Tương Khắc / Phá Giải (Counterplay chiến thuật & Boss):**
   - `Dương` đánh vào mục tiêu đang tích `Âm` $\rightarrow$ **Thuần Dương Phá Băng:** Xóa ấn Âm để đẩy lùi thanh Trì Trệ / phá giáp (`breakGauge`).
   - `Nhu` đánh vào mục tiêu đang tích `Cương` $\rightarrow$ **Tá Lực Đả Lực:** Triệt bớt uy lực đòn kế tiếp của địch + hồi Thể/Nội Lực cho bản thân.
   - `Dương` đánh vào `Độc` $\rightarrow$ **Dương Khí Trừ Độc:** Đốt sạch ấn Độc để gây nổ chuẩn hoặc giải độc khi tự phòng.

### 2.3. Kiểm Kê Chuyển Đổi `91` File Đang Dùng Ngũ Hành Trong `src/`

Kết quả quét trực tiếp toàn bộ `src/` (loại file test) cho thấy đúng **`91` file prod** có từ khóa Ngũ Hành, phân thành 7 cụm cần quy đổi gọn trong `Phase V3-1`:

1. **Foundation & Reaction (`8` file):** `core/foundation/element.ts` $\rightarrow$ `internalNature.ts`; `core/reaction/*` (`6` file) + `data/reaction/ReactionDefinitions.ts` đổi nhãn/điều kiện sang 8 Phản Ứng Nội Kình.
2. **Contracts & Stats (`13` file):** `core/contracts/*.ts` (`12` file) + `core/breakthrough/BreakthroughGate.ts`; sửa `qualifications.ts` từ `6 Vũ Khí x 5 Ngũ Hành` thành **`6 Vũ Khí x 6 Nội Tức`** (`gang, rou, yang, yin, du, diaohe`).
3. **Môn Phái & Tâm Pháp (`20` file):** `core/sect/**` (`17` file) + `data/heart-methods/**` (`3` file). Mỗi môn phái & chiêu 3D giữ nguyên cơ chế, chuyển nhãn sang Nội Tức (VD: Thiếu Lâm thiên `Cương/Dương`, Võ Đang thiên `Nhu/Điều Hòa`, Cái Bang `Cương/Dương`, Đào Hoa `Âm/Nhu`, Ngũ Độc `Độc/Âm`).
4. **Combat & 3D VFX (`27` file):** `core/combat/` (`2`), `core/world-combat/` (`13`), `core/nodes/DualSealAffixRunner.ts` (`1`), `game/ws3d/` (`10`), `data/martial-arts/voMonBasicKit.ts` (`1`). Ánh xạ màu shader/aura 3D theo 6 Nội Tức (Cương vàng-đồng, Nhu lam-ngọc, Dương đỏ-hổ phách, Âm tím-băng, Độc lục-tử, Điều Hòa trắng-vàng Thái Cực).
5. **Bách Nghệ, Trang Bị & Bảo Thạch (`6` file):** `WuXingProfessionSystem.ts` $\rightarrow$ `BachNgheProfessionSystem.ts`, `wuXingProfessionCatalog.ts`, `wuXingWorldNodes.ts`, `gemsAndItemsCatalog.ts` (Bảo Thạch khảm tăng Nội Tức / Cơ Bản Công / Tương Hợp Nội Kình thay vì Kim-Mộc-Thủy-Hỏa-Thổ).
6. **Thần Binh, Thiên Phú, Phó Bản & Quái (`10` file):** `MingJiSystem.ts`, `NatalMingJiSection.vue`, `TalentSystem.ts`, `talentPoolCatalog.ts`, `wuxiaDungeonsCatalog.ts` (`5` Boss Hoàng Kim gắn 5 cực Nội Tức + Điều Hòa ẩn), `wave1Mobs.ts`, `wave4WorldSpawns.ts`.
7. **Thế Giới, NPC, Quest & UI (`7` file):** `WorldMapContract.ts`, `data/maps/*` (`5`), `NpcInteractionAuthority.ts`, `SessionM3Actions.ts`, `WorldViewport.vue`, `wuxiaQuestCatalog.ts`, `wuxiaStoryQuests.ts`.

---

## Phần 3 — Hệ Tâm Pháp & Võ Kỹ Tự Do Kiểu *《下一站江湖Ⅰ》*

### 3.1. Mô Hình Dữ Liệu Mới: Tách "Bí Kíp Tâm Pháp" Khỏi "Võ Kỹ Rời"

Thay `CombatHeartMethodDef` (`skills.length(4)` cố định) bằng 2 khái niệm liên kết sạch:

- **`HeartMethodScrollDef` (Bí Kíp Tâm Pháp — Cương/Nhu/Dương/Âm/Độc/Điều Hòa):**
  - Chứa: `nature`, `rarity`, `sectExclusive`, `baseStats`, `mainCoreTrait` *(Công Thể chỉ kích khi đặt vào ô **Chủ**)*, `subPassives` *(Đặc Kỹ kích ở cả **Chủ** lẫn **Phụ**)*, `insightPerSecond` *(dùng cho Tu Luyện Offline khi đặt làm Chủ)*, và **`unlockTree`** *(cây tu luyện tốn `Cảm Ngộ` + `Kinh Nghiệm Tâm Pháp` / yêu cầu Luyện Nghệ để mở khóa chỉ số, Đặc Kỹ, và **Võ Kỹ rời**)*.
- **`UnlockedMartialSkillDef` (Võ Kỹ Rời — Độc Lập Sau Khi Mở Khóa):**
  - Chứa: `skillId`, `nature` *(Hành chiêu thức)*, `slotKind` (`'auto' | 'special_w' | 'agile_e' | 'ultimate_r' | 'parry_q'`), `weaponRequirement` (`fist | sword | saber | spear_staff | dual_dagger | hidden_flute | 'any_weapon'` cho Thân Pháp/Nội Công), `stages` & `vfx3d` Cổ Long 1:1, và mức thuần thục chiêu (`Sơ Khuy -> Thuần Thục -> Tinh Thông -> Hóa Cảnh`).
- **Trang bị trên nhân vật (`EquippedHeartMethodsV3` & `EquippedSkillLoadoutV3`):**
  - **Ô Tâm Pháp:** `1` **Chủ Tâm Pháp** (`100%` stats + Công Thể + Offline `insightPerSecond` + tính Quán Thông) + **`1..4` Phụ Tâm Pháp** (mở 1 ô mỗi Đại Cảnh Giới: *Hậu Thiên 1, Tiên Thiên 2, Tông Sư 3, Đại Tông Sư 4*; mỗi Phụ góp `33%` stats nền + toàn bộ Đặc Kỹ + điểm Hành).
  - **Thanh Võ Kỹ:** `4` ô `[1] Auto`, `[2] W`, `[3] E (Thân Pháp)`, `[4] R (Tuyệt Kỹ)` + `[Q] Đỡ Đòn`. **Luật cứng:** Luôn khóa lắp và khóa xuất chiêu theo **đúng loại Vũ Khí đang cầm**; sai vũ khí $\rightarrow$ không cho dùng.

> **Lợi ích thực dụng lớn:** Toàn bộ hơn `24` chiêu 3D Cổ Long 1:1 hiện có (La Hán Quyền, Vi Đà Côn, Nhiên Mộc Đao, Thái Cực, Lưỡng Nghi, Chân Võ, Đả Cẩu Quyền `vo_mon_tam_bo_quyen`) **giữ nguyên `100%` animation & VFX 3D**, chỉ tách khỏi hộp cứng 4 chiêu để thành phần thưởng mở khóa từ từng cuốn Tâm Pháp tương ứng!

### 3.2. Bộ Quy Tắc Thưởng / Phạt / Dung Hợp / Tẩu Hỏa (Mở Rộng Sâu)

1. **Tầng 1 — Quán Thông Võ Kỹ (Từng chiêu `[1..4]` đối chiếu Chủ Tâm Pháp):**
   - **Đồng Hành** *(chiêu cùng Hành Chủ, hoặc Chủ là `Điều Hòa`)*: **+18% uy lực**, giảm `-10%` tiêu Nội Lực; riêng tầng *Hóa Cảnh* mở biến thể phụ (thêm hit, giảm CD hoặc áp ấn Nội Kình).
   - **Trung Tính** *(chiêu hợp cặp Tương Hợp với Chủ nhưng không trái cực, hoặc mang Nội Tức `Độc` bách đáp)*: giữ nguyên **100%** thông số.
   - **Nghịch Cực** *(VD: chiêu `Âm` trong Chủ `Dương`, hoặc `Nhu` trong Chủ `Cương` khi chưa có Điều Hòa)*: vẫn bấm được tự do, nhưng chịu **Phạt Nghịch Khí**: `+30%` tiêu Nội Lực, `+18%` hồi chiêu, `-15%` độ mạnh ấn Nội Kình.
2. **Tầng 2 — Tâm Pháp Dung Hợp (`1` Chủ + `1..4` Phụ):**
   - Mỗi cuốn Tâm Pháp đóng góp trọng số Hành (`Chủ = +2`, `Phụ = +1`). Hệ thống kiểm tra bảng **Cộng Hưởng / Dung Hợp (`FusionRuleDef`)**:
     - *Thuần Cực (`>= 4` điểm 1 Hành):* **Chí Cương Bá Thể** (bỏ qua 1 phần giáp), **Chí Nhu Tá Kình** (tăng cửa sổ đỡ đòn & phản kích), **Thuần Dương Vô Cực** (hồi HP/Ward khi xuất chiêu), **Chí Âm Tuyệt Mạch** (tăng chuỗi khống chế), **Vạn Độc Bất Xâm** (miễn DoT + DoT có thể bạo kích).
     - *Song Hành Bổ Trợ (`Cương+Dương`, `Âm+Nhu`, `Độc+Âm`, `Độc+Dương`):* mở khóa hiệu ứng kép (VD: *Liệt Diễm Cuồng Cương*, *Băng Tâm Nhược Thủy*).
     - *Bộ Danh Công Ẩn:* ghép đúng tên cặp bí kíp truyền thuyết (VD: *Thái Cực Tâm Kinh + Thuần Dương Vô Cực Công* hoặc *Vạn Độc Chân Kinh + Ám Ảnh Tâm Pháp*) mở **Danh Hiệu Dung Hợp & Passive Riêng**.
   - **Điều Hòa Hóa Giải:** Có ít nhất `1` Phụ (hoặc Chủ) hệ **`Điều Hòa`**: xóa toàn bộ phạt Nghịch Khí của các cực đối lập; nếu tổng điểm hai cực đối lập bằng nhau (`Cương == Nhu` hoặc `Dương == Âm`) kích hoạt **Cảnh Giới Cân Bằng** *(Thái Cực / Cương Nhu Tịnh Tế)* cộng thưởng hồi Nội Lực & Chân Khí Bị Động.
3. **Tầng 3 — Xung Đột Nội Tức & Lối Chơi "Tẩu Hỏa / Nghịch Khí" (Risk vs Reward):**
   - Nếu người chơi **KHÔNG dùng `Điều Hòa`** mà cố tình lắp cả `Chủ` và `Phụ` thuộc 2 cực xung đột (`Cương ↔ Nhu` hoặc `Dương ↔ Âm`), nhân vật rơi vào trạng thái **Nội Tức Xung Đột / Nghịch Khí**:
     - **Phạt:** Mỗi lần tung chiêu tự mất `%` HP hiện tại (không gây chết — sàn `1` HP), tăng `+20%` tiêu Nội Lực và giảm `-25%` hiệu quả trị thương nhận vào.
     - **Thưởng Đánh Đổi:** Đổi lại được tăng **Xuyên Giáp + Bạo Kích + Sát Thương khi máu thấp** theo số điểm xung đột *(build "Bán Máu Đoạt Mệnh" cho cao thủ thích mạo hiểm)*.

---

## Phần 4 — Hệ Dưỡng Thành (*Tale of Wuxia*) & Gia Viên Hưu Nhàn 3D (Quỹ Tách Biệt)

### 4.1. Vòng Lặp Dưỡng Thành Ngày (*Tale of Wuxia* — Gắn Quỹ 1 `ClaimResourcePool 24h`)

Vào đánh quái/Phó bản/Boss **vẫn hoàn toàn miễn phí (`0` Thể Lực)**; Quỹ **Tinh Lực Ngày (`480..1080`, hồi `24h`)** được dùng để người chơi tự chọn **1 trong 4 hướng tiêu mỗi ngày**, kèm thanh **Tâm Trạng / Hào Khí (`0..100`, ảnh hưởng `0.85x..1.20x` kinh nghiệm luyện công)**:

1. **Luyện 6 Môn Cơ Bản Công** *(thay hoàn toàn nút auto-win ở `NguCanTrainingSystem.ts`)*:
   - **Ngạnh Công** *(Thể Phách / Giáp)*, **Nhuyễn Công** *(Phản Kích / Né)*, **Khinh Công** *(Thân Pháp / Tốc Chạy)*, **Nội Công** *(Nội Lực / Độ Thuần Khí)*, **Nhãn Công** *(Chính Xác / Bạo Kích)*, **Nhĩ Công** *(Cửa Sổ Đỡ Đòn `[Q]` / Né Phục Kích)*.
   - Luyện qua minigame ngắn chuẩn *Tale of Wuxia* hoặc chấm công theo điểm Tâm Trạng; lên mốc để **đạt điều kiện học bí kíp Tâm Pháp cao cấp**.
2. **Luyện Lục Nghệ (Cầm – Kỳ – Thi – Họa – Trà – Tửu):**
   - Ngoài dùng để **mở khóa điều kiện lĩnh ngộ bí kíp trấn phái / kỳ ngộ** (VD: Đào Hoa Đảo cần *Cầm/Kỳ*, Võ Đang cần *Thi/Trà*, Cái Bang cần *Tửu Nghệ*), mỗi môn Lục Nghệ cấp cao còn cho **bị động bổ trợ tinh tế** (Tửu Nghệ tăng hiệu quả Mỹ Tửu, Trà Đạo hồi Tâm Trạng nhanh, Kỳ Đạo tăng Kháng Khống Chế...).
3. **Nhàn Du Giang Hồ (闲逛 trên 11 vùng):**
   - Dùng ít Tinh Lực dạo Thành Trấn/Sơn Môn/Dã Ngoại gặp NPC (`59` NPC hiện có), tặng quà đặc sản Gia Viên tăng hảo cảm để mở **chuỗi Kỳ Ngộ độc bản & bí kíp Tâm Pháp ẩn**.
4. **Mở Thưởng Chiến Đấu (`1x..3x`):** Giữ nguyên cho Phó bản, Boss Hoàng Kim, Sát Thủ.

### 4.2. Gia Viên Hưu Nhàn 3D — Tiểu Viện Cá Nhân (Quỹ Tách Biệt `2.B`)

- **Không gian & Quỹ riêng:** Là một **Bản Đồ Tiểu Viện 3D** riêng biệt (với đồng hồ chín tự nhiên + **Lượt Chăm Sóc Gia Viên / ngày** độc lập hoàn toàn với Thể Lực chiến đấu; có thể mời bạn Co-op sang câu cá, uống trà).
- **4 Hoạt Động Cốt Lõi & Con Đường Mạnh Lên Phi Chiến Đấu:**
  1. **Vườn Rau / Dược Viên (`Trồng Trọt`):** Gieo hạt rau quả, trà lá, thảo dược; bón tưới theo thời gian thực để thu **Cảm Ngộ nhàn tản** + cộng điểm **Nội Công / Ngộ Tính** & nguyên liệu cho *Y Sư / Trù Sư*.
  2. **Ao Cá & Câu Cá (`Ngư Phủ`):** Nuôi cá theo bể & minigame câu cá bên cầu gỗ; rèn **Nhuyễn Công & Nhĩ Công** vĩnh viễn + câu được **Cá Quý / Cổ Vật Trôi Sông** (đôi khi câu ra cả trang tàn quyển bí kíp!).
  3. **Sân Nuôi Tằm / Gia Cầm & Vườn Cây:** Thu tơ lụa *(nguyên liệu may/thợ rèn/quà NPC)* và tăng **Phúc Duyên / Ngạnh Công**.
  4. **Bếp Lửa & Hầm Rượu Gia Viên:** Chế biến cá & rau vừa thu hoạch thành **Cơm Nhà / Dược Thiện / Mỹ Tửu** ăn để tăng **Tâm Trạng**, tăng **giới hạn chỉ số Cơ Bản Công vĩnh viễn** (có trần ngày chống nổ chỉ số), hoặc đẩy tốc độ tu luyện Offline.
- **Đỉnh Cao Đường Hưu Nhàn — Bộ Tâm Pháp Ẩn Sĩ (*Ngư – Tiều – Canh – Độc*):** Khi cấp Gia Viên đạt các mốc lớn sẽ mở khóa bộ Tâm Pháp `Nhu` / `Điều Hòa` độc quyền cho người chơi thuần hưu nhàn, đồng thời bán đặc sản dư lên **Chợ Ký Gửi** để mua thần binh/bí kíp mà không cần cày Boss suốt ngày.
- **Kinh tế 5 Nghề Bách Nghệ (Phi Ngũ Hành):** Tách thành bảng riêng (**Thiết Tượng – Lâm Nông – Y Sư – Trù/Tửu Sư – Tiêu Sư**), luyện tự do cả 5 nghề song song, bán thừa qua Chợ và đảm bảo ở Solo Mode vẫn đủ nguyên liệu tự rèn đồ qua Thương Hội NPC.

---

## Phần 5 — Phân Quyền Thực Thi Theo Owner & Lộ Trình `Phase V3-0 -> Phase V3-4`

Để giữ vững kỷ luật **`1 Agent = 1 Mảng Duy Nhất`** ([HO_SO_20_OWNER_AGENTS.md](./HO_SO_20_OWNER_AGENTS.md)):
- **20 Owner hiện tại** giữ nguyên phạm vi cốt lõi và chịu trách nhiệm nâng cấp chính mảng của mình theo kiến trúc `v3.0`.
- Đến **`Phase V3-3`**, đề xuất tách thêm **2 Owner chuyên trách mới** (vì giới hạn 10 agent đã bỏ và đây là 2 domain hoàn toàn độc lập):
  - **`Owner 21` (Dưỡng Thành *Tale of Wuxia*):** Quản lý Cơ Bản Công 6 môn, Lục Nghệ, Tâm Trạng/Hào Khí, Nhàn Du kết giao NPC.
  - **`Owner 22` (Gia Viên Hưu Nhàn 3D):** Quản lý Tiểu Viện 3D, Vườn Rau/Dược, Ao Cá/Câu Cá, Chăn Nuôi, Bếp/Hầm Rượu, Tâm Pháp Ẩn Sĩ.

| Pha | Mục Tiêu Nghiệp Vụ | Việc Cốt Lõi | Owner Phụ Trách |
|---|---|---|---|
| **Phase V3-0** | **Vá lỗi P0 dữ liệu & bug runtime** | Vá mất đồ khi túi đầy (`LocalConsignmentMarket`), thêm FIFO Escrow (`SilverLedger`), sửa `raise_sub_roll`, sửa `invariants.ts` vs 10h, sửa `Spirit Strike` & `SPIRIT_WEAPON_HEX`, nối `SaveCoordinator`. | `Owner 01, 10, 11, 12, 13, 17, 19` |
| **Phase V3-1** | **Xóa Ngũ Hành $\rightarrow$ Lục Nội Tức & 5 Nghề Tự Do** | Thay `element.ts` bằng `internalNature.ts` (`gang/rou/yang/yin/du/diaohe`), chuyển 8 Phản Ứng Nội Kình, đổi Tạo Nghệ `6 Vũ Khí x 6 Nội Tức`, đổi nhãn `91` file prod, tách 5 Nghề Bách Nghệ vận hành tự do (0 cooldown tuần) + Thương Hội NPC cho Solo. | `Owner 02, 04, 06, 07, 10, 11, 12, 15, 17` |
| **Phase V3-2** | **Tâm Pháp & Võ Kỹ Tự Do *Giang Hồ Truyện*** | Refactor `HeartMethodSystem` thành `1 Chủ + 1..4 Phụ`, tách 24+ chiêu 3D Cổ Long khỏi hộp cứng 4 chiêu thành Võ Kỹ rời (khóa đúng Vũ Khí), cài đặt 3 tầng **Quán Thông / Dung Hợp / Tẩu Hỏa Nghịch Khí** & cây tu luyện bí kíp. | `Owner 03, 04, 05, 06, 07, 17, 19` |
| **Phase V3-3** | **Thế Giới Đầy Đặn, Dưỡng Thành & Gia Viên 3D** | Hoàn tất `36` chiêu 3D cho `Cái Bang / Đào Hoa / Ngũ Độc` + GLB `hidden_flute` & `dual_dagger`; lấp quái `8/11` vùng + Đấu trường Phó Bản/Boss 3D thật; dựng **Dưỡng Thành *Tale of Wuxia*** (`Owner 21`) & **Gia Viên Hưu Nhàn 3D** (`Owner 22`). | `Owner 07, 08, 09, 15, 18, 20` + `Owner 21, 22` |
| **Phase V3-4** | **Online Chuẩn *Where Winds Meet* (`Supabase`)** | Bật `WorldMode` (`solo / online_hub / coop_instance`), Supabase Auth + Cloud Save CAS/WAL, Chợ Ký Gửi & Gacha RPC thật, **Bia Lưu Bút**, **Tỷ Thí Ảnh Thân**, **Smart Assist**, và **Opt-in Bounty Invasion Tiêu Hoàng Gia**. | `Owner 13, 14, 15, 16, 17, 18, 19` |
