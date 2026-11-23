# Chương #8 — 4 Hệ Võ Công, Hộp Tâm Pháp Chiến Đấu & Bộ Kỹ Năng 2.5D

- **Trạng thái:** ✅ Đã chốt — `v2.1 — Code-Aligned` (`2026-11-21` — tách biệt với Môn Phái Kim Dung ở Chương #17)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Tài liệu & Code gốc trên `master`:** `game/docs/systems/{skills,cultivation-paths}.md`, `src/core/skill-set/{SkillSetController,PassiveBinding,SkillScaling,SkillSetTypes}.ts`, `src/core/player/CultivationPathSystem.ts`, `src/core/world-combat/{WorldCombatRuntime,WorldSkillDeliverySystem}.ts`, `src/core/world-combat/executors/{KiemTuExecutor,PhapTuExecutor,TheTuExecutor,ThaiHuyenExecutor}.ts`, `src/core/reaction/RealtimeReactionAdapter.ts`, `src/core/betaFeatureFlags.ts`, `src/data/skill-set/{SkillSetRegistry,ThaiHuyenSkillSets}.ts`

---

## 1. Bỏ Khóa Cứng Hệ Võ Công — Tự Do Sưu Tầm & Đổi Tâm Pháp Chiến Đấu

- **Xóa bỏ khóa cứng "1 trong 4 Hệ Tu Luyện suốt đời" (`CultivationPathSystem.ts:318-364`):**
  - Mỗi **Tâm Pháp Chiến Đấu** đóng vai trò một **"cái hộp"** chứa trọn bộ chiêu thức thực chiến. Người chơi tự do sưu tầm nhiều Tâm Pháp Chiến Đấu qua kỳ ngộ giang hồ hoặc Môn Phái (Chương #17) và chuyển đổi qua lại ngoài giao tranh, thay vì bị trói cố định vào 1 hệ duy nhất suốt đời.
- **Tách rạch ròi với Môn Phái (Chương #17):** Khả năng **chuyển đổi tự do Tâm Pháp Chiến Đấu** độc lập với việc **gia nhập 1 Môn Phái Kim Dung**. Môn Phái cung cấp *cơ chế đặc trưng riêng + Tâm Pháp Trấn Phái*, còn hộp Tâm Pháp Chiến Đấu quyết định *bộ 4 chiêu & executor vận hành* khi ra đòn.

---

## 2. Mô Hình Kỹ Năng 2.5D Mới: `4` Chủ Động + `4 + Cảnh Giới` Bị Động

### 2.1. Hiện trạng Skill Set v4.0 trên `master` (`SkillSetTypes.ts:48-60,244-295`)
Audit code thật xác nhận trên `master` đang tồn tại 2 cấu hình khác nhau:
- 3 hệ chuẩn (`sword_pathway`, `spell_pathway`, `body_pathway`): `4` ô chính (`auto`, `special`, `agile`, `ultimate`) + `4` ô bị động (`passive_1..4`) = **`8` ô** (và `mortal_vo_hoc` khóa `ultimate` ở `mortal`, `SkillSetController.ts:439-441`).
- Riêng `thai_huyen_pathway` đã mở tới **`16` ô** (`4` ô chính + `12` ô bị động `passive_1..12` chia 3 hàng ở `ThaiHuyenSkillSets.ts:471-793`).
- Đồng thời các ô `passive_1..4` hiện chỉ mở dần từ `foundation_establishment` Lv1/4/8/12 (`SkillSetController.ts:411-423`), chưa mở `4` ô ngay từ đầu game.

### 2.2. Hợp đồng v2 thống nhất: `4` Chủ Động + `4 + Cảnh Giới` Bị Động

| Nhóm kỹ năng | Số lượng ô (Slot) | Luật mở khóa & Trang bị | Ràng buộc kiến trúc |
|---|---:|---|---|
| **Bộ Chủ Động (`Active / Combat Box`)** | **`4` ô (`auto`, `special`, `agile`, `ultimate`)** | Gắn trực tiếp vào **Hộp Tâm Pháp Chiến Đấu** đang mang: gồm **1 Đánh thường / Auto** + **3 chiêu chủ động** (*Tuyệt Kỹ*, *Thân Pháp*, *Ngộ Kỹ*; gỡ khóa `ultimate` kiểu cũ hoặc mở rõ điều kiện theo từng bộ Tâm Pháp). | Thi triển qua vòng lặp 60Hz `WorldCombatRuntime` & 4 Executor. |
| **Bộ Bị Động (`Passive Slots`)** | **`4 + bậc cảnh giới`** | Mở khóa Bị Động từ Cây Nút Tâm Pháp / Kỳ ngộ rồi **tự do chọn & lắp** vào các ô Bị Động. Bắt đầu từ **`4` ô ngay ở Hậu Thiên** và cộng thêm `+1` ô mỗi khi lên Đại Cảnh Giới (`Tiên Thiên: 5`, `Tông Sư: 6`, `Đại Tông Sư: 7`…). | Giữ bất biến `ARCH-008`: `resolveSkillSetPassiveStatModifiers(player)` (`PassiveBinding.ts`) phải thuần khiết 100%, gỡ import `isThaiHuyenChanYAuthorized` từ `HeartMethodSystem.ts` (`PassiveBinding.ts:3,70`). |

- **Tái cấu trúc bắt buộc ở `PassiveBinding.ts` & 4 Executor:** Hiện tại `PassiveBinding.ts:26-35` khóa bị động theo cặp `(slotId, lineageId)`, còn `KiemTuExecutor`, `PhapTuExecutor`, `TheTuExecutor`, `ThaiHuyenExecutor` đọc các struct cứng `passive_1..12` (*`TrucCoSlotModifiers`, `PhapTuTrucCoModifiers`, `TheTuTrucCoSlotModifiers`, `ThaiHuyenTrucCoModifiers`*). Để Bị Động tự do phối ghép chéo (Chương #9), hiệu ứng Bị Động phải đăng ký theo **Passive Skill ID + Tag/Modifier**, không neo vào số thứ tự ô `passive_1..12`.

---

## 3. Tái Sử Dụng 4 Executor 2.5D & Hạ Tầng Phân Phối Đòn Đánh

- **Định vị đúng owner trong code `master`:**
  - `WorldSkillDeliverySystem.ts` chỉ quản lý 4 `vo_hoc_*` stage spec (`single_target`, `ground_target`, `self_aoe`) và `computePlayerAgilityMoveProfile` (`:91-196,453-501`).
  - Hình thái chiêu thức quạt/chữ nhật, đạn đạo, vùng mặt đất và nhảy bổ nằm trực tiếp trong **4 Executor + `WorldCombatRuntime.ts`**.
  - Luật chống tự kích nổ vô hạn (`hitGroupId`, `maxReactionsPerHitGroup = 1`, `residualLockedHitGroupId`) nằm trong **`src/core/reaction/RealtimeReactionAdapter.ts:39-45,149-196`**.
- **Bật cờ Thể Tu (`betaFeatureFlags.ts:14`):** Hiện `bodyPath` đang bị tắt (`false`) trên `master` → phải bật khi chuyển thể `TheTuExecutor.ts` sang hệ Võ Công Ngoại Gia / Kim Cang.

| Executor gốc (`master`) | Dòng Tâm Pháp Chiến Đấu Cao Võ mới | Cơ chế cốt lõi giữ lại & chuyển ngữ |
|---|---|---|
| `ThaiHuyenExecutor.ts` | **Thái Huyền Kinh / Quyền Cước Hỗn Nguyên** | Chuỗi quyền cước cận chiến, thân pháp né đòn – phản kích *(chỉnh `getMaxAllowedPoemLines` hết phụ thuộc hardcode `realm` cũ)*. |
| `KiemTuExecutor.ts` | **Kiếm Pháp Môn Phái / Giang Hồ** | Tích *Kiếm Ý*, điều khiển *Kiếm Ảnh* (`SwordBodyRuntime.ts`) / *Kiếm Khí Tung Hoành* và sát thương xuyên giáp / *Liệt Thương* *(bỏ hình ảnh cưỡi phi kiếm)*. |
| `TheTuExecutor.ts` | **Ngoại Gia / Kim Cang Quyền – Đao Pháp** | Tích *Nội Kình* & *Huyết Khí*, chuyển thế công/thủ, bá thể, khiên sinh lực và chấn địa *(bật lại `bodyPath`)*. |
| `PhapTuExecutor.ts` | **Ngũ Hành / Âm Dương Chưởng Pháp** | Giữ cơ chế 5 Ấn & **10 Phản Ứng Ngũ Hành** (`RealtimeReactionAdapter.ts`), thể hiện thành *Hàn Băng / Liệt Diễm / Lôi / Độc / Cương Khí* *(mở rộng quyền kích 10 phản ứng `['sinh', 'khac']` khỏi khóa `spell_pathway` ở `WorldCombatRuntime.ts:276-288`)*. |

---

## 4. Checklist Gỡ Khóa Luật A13 & Cạm Bẫy Chuyển Đổi Trên `master`

Vì Chương #8 bỏ khóa cứng 1 Hệ suốt đời để mở đường cho **Tâm Pháp Chiến Đấu linh hoạt** (và chuyển trục cô lập sang **Môn Phái Kim Dung** tại Chương #17), đợt refactor bắt buộc xử lý đồng bộ **6 điểm khóa cứng trên `master`**:

1. **Bỏ thay thế bộ chiêu theo Đại Cảnh Giới (`SkillSetController.ts:244-278,458-502`):** Dừng hành động reset cấp chiêu về Lv1 và thay nguyên kit `Mortal -> LK -> KD` khi lên cảnh giới; thay bằng nâng cấp trực tiếp bằng `combatExp` + `insightCurrent` và cây nút bên trong từng Tâm Pháp Chiến Đấu.
2. **Tháo `Object.defineProperty` ẩn (`CultivationPathSystem.ts:243,256,332,372`):** Gỡ thuộc tính không đếm được (`enumerable: false`) `player.pathwayId` (vốn bị `structuredClone` làm mất) và tách đồng bộ trạng thái giữa `SkillSetController`, `SkillExecutorRegistry` và `GameManagerSkillSetOps.ts` (đang dùng `activeSkillSetOpsInstance` toàn cục).
3. **Gỡ gọi cứng `ThaiHuyen` trên UI (`WorldExplorationSurface.vue:1960,2021,2041,2178`):** Hiện UI gọi thẳng `worldCombatOps.runtime.getThaiHuyenExecutor().isHoldQActive()`. Phải đưa về interface chung của **Executor đang kích hoạt** để cả 4 dòng Tâm Pháp đều chạy mượt.
4. **Cập nhật Kiểm thử Kiến trúc & Luật A13 (`game/tests/architecture/cultivationPathIsolation.test.ts` + `AGENTS.md`):** Chuyển trục Rule A13 từ 4 Hệ tu luyện cố định sang **`MartialSectKit` / `MartialSectRegistry`** (mỗi Môn Phái Kim Dung là 1 module cô lập hoàn toàn ở Chương #17), đồng thời cho phép hệ thống chiến đấu chuyển đổi Tâm Pháp Chiến Đấu thông qua `SkillBoxAdapter` không phụ thuộc `pathwayId`.
5. **Cập nhật SQL `public._check_save_payload` (`202611100001...:341-384`):** Tháo quy tắc cấm lưu thông tin Tâm Pháp Chiến Đấu ở `mortal` và quy tắc ép khớp `cultivationWay = 'spell_pathway'` với `spellPath.element` / `nodeLevels`.
6. **Hệ thống Độ Hiếm (`Rarity / Power Tier`) chung cho cả 3 Tâm Pháp:** Độ hiếm quyết định tốc độ/Ngũ Căn (Tu Luyện), độ đặc dị bộ 4 chiêu (Chiến Đấu) và perk năng suất (Nghề).
