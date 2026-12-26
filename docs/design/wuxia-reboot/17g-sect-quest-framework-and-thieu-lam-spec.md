# Phụ Lục 17G — Đặc Tả Khung Mẫu Chung Nhiệm Vụ Môn Phái (Rule A13), Danh Mục Nhiệm Vụ Thiếu Lâm Tự & Đại Chuỗi Bí Tịch `Tẩy Tủy Kinh` (`v3.8`)

* **Phiên bản:** `v3.8` (`2026-12-26`) — Đặc tả Kiến trúc Mẫu Chung **6 Tầng** cho Ngũ Đại Môn Phái + Full Spec **`23` Nhiệm Vụ Thiếu Lâm Tự (`SQ-TL-01 .. SQ-TL-19D`)** + Đặc tả Tâm Pháp `T5` Độc Bản **`Tẩy Tủy Kinh` (`thieu_lam_tay_tuy_kinh`)**.

* **Tài liệu liên quan:** `05-cultivation-realms-heart-methods.md`, `08a-jianghu1-xinfa-skills-complete-port.md`, `08b-kim-dung-complete-martial-arts-compendium.md`, `15a-wuxia-quest-lines.md`, `17-martial-sects-kim-dung.md`, `17b-sect-01-thieu-lam.md`, `20b-ngu-dai-khai-thac-va-chat-cay-world-spec.md`.

* **Phạm vi mã nguồn mục tiêu:**

  * Hợp đồng & điều phối chung: `src/core/sect/SectQuestContracts.ts`, `src/core/sect/MartialSectKit.ts`, `src/core/contracts/wuxiaContent.ts`, `src/core/quest/WuxiaQuestSystem.ts`, `src/core/quest/WuxiaRewardApplier.ts`.

  * Tâm Pháp & Hiệu ứng thực chiến `Tẩy Tủy Kinh`: `src/data/xinfa/portedXinfaDataset.json`, `src/data/xinfa/xinfaCatalogV3.ts`, `src/core/combat/XinfaPassiveRuntimeV34.ts`, `src/core/combat/HeartMethodAuraStateV34.ts`.

  * Module Thiếu Lâm (cô lập 100% theo Rule A13): `src/core/sect/modules/thieu_lam/thieuLamQuests.ts`, `src/core/sect/modules/thieu_lam/thieuLamManualQuests.ts`, `src/core/sect/modules/thieu_lam/thieuLamModule.ts`.

  * Hội thoại & Giao diện: `src/data/npcs/npcDedicatedProfiles.ts`, `src/components/sect/SectSanctumRankCard.vue`, `src/components/sect/SectSanctumGaugeCard.vue`, `src/locales/vi.json`, `src/locales/en.json`.

## Phần I — Hiến Pháp & Khung Mẫu Chung 6 Tầng Nhiệm Vụ Môn Phái (Chuẩn Rule A13)

### 1.1. Sáu Bất Biến Kiến Trúc & Kinh Tế (`Universal Sect Quest Invariants`)

1. **Cô lập tuyệt đối theo Rule A13 (`0` nhánh `if (sectId === ...)` ở Core):**

   * `src/core/quest/**`, `src/core/combat/**`, `src/data/quests/wuxiaQuestCatalog.ts` và `SaveSystem` tuyệt đối không import trực tiếp file con trong `src/core/sect/modules/<sectId>/**` và không kiểm tra tên phái.

   * Mỗi `MartialSectModule` tự khai báo mảng `readonly sectQuests?: readonly SectQuestDef[]`. `MartialSectRegistry` tổng hợp động danh sách nhiệm vụ từ các phái để `WuxiaQuestSystem` tra cứu theo `questId`.

   * Mọi tác động đặc thù lên trạng thái riêng của phái (cộng điểm thanh đặc trưng, mở ấn chứng thăng bậc, xóa phạt giới luật, chuyển nhánh, giảm tải phản phệ) đều đi qua cổng hẹp `MartialSectModule.handleModuleDuty(dutyId, params, rawState, ctx)`.

2. **Phi tuyến tính & Tôn trọng Tán Tu (`0` Forced Rail):**

   * Người chơi `Vô Môn Vô Phái` (`activeSectId === null`) không bị khóa bất kỳ vùng bản đồ chung, Bí Cảnh, Kỳ Ngộ hay Lục Nghệ nào.

   * Trong nội bộ môn phái, chỉ **Tầng I (Nhập Môn)** là điều kiện gia nhập và **Tầng II (Khảo Thí Thăng Phẩm)** gắn với 3 mốc lên bậc `0 → 1 → 2 → 3`; các chuỗi **Tầng III (Đạo Tâm Đặc Trưng)**, **Tầng IV (Ủy Thác Sơn Môn)**, **Tầng V (Sám Hối / Xuất Sư)** và **Tầng VI (Chuỗi Nhiệm Vụ Bí Kíp & Bí Tịch Ẩn Tàng)** mở song song theo thực lực tự nhiên.

3. **Không khóa Bí Kíp V3 & Hài Hòa Tàng Kinh Các — Truyền Thừa (`0` Sect-Lock + `duplicateScrollFallbackReward`):**

   * Mọi Tâm Pháp & Bí Kíp Võ Học đã lĩnh ngộ (dù đổi từ Tàng Kinh Các hay đắc được qua Chuỗi Nhiệm Vụ Bí Kíp Tầng VI) **không bao giờ bị khóa hay xóa khi rời/phản phái**; chỉ `Tán Công` tự nguyện mới hoàn `80%` Tâm Đắc + Võ Học.

   * Để tránh biến Tàng Kinh Các thành "cửa hàng mua sách vô hồn" nhưng cũng không chặn người chơi thích tự cày Cống Hiến đổi sớm:

     * **Sách Tàng Kinh Các (`Tier A`):** Các chuỗi nhiệm vụ bí kíp tương ứng sẽ trao thẳng sách (`unlockScrollId`) khi hoàn thành khảo nghiệm truyền công; nếu người chơi đã chủ động bỏ Cống Hiến đổi quyển đó trước ở Tàng Kinh Các, hệ thống tự động kích hoạt **`duplicateScrollFallbackReward`** (hoàn trả Cống Hiến tương ứng + thưởng gói lớn `Tâm Đắc / Võ Học` để điểm nút DAG, đảm bảo `0` thiệt thòi, `0` kẹt tiến trình).

     * **Tuyệt Thế Bí Tịch Ẩn Tàng Ngoài Tàng Kinh Các (`Tier B` — 1 Quyển `T5` Độc Bản / Phái):** Không nằm trên kệ Tàng Kinh Các, không thể mua bằng Cống Hiến hay Bạc, **chỉ có thể đắc được duy nhất qua Đại Chuỗi Nhiệm Vụ Bí Tịch 4 Chương** tại thánh địa bản phái (với Thiếu Lâm là **`Tẩy Tủy Kinh` tại Đạt Ma Động**).

4. **Kinh tế sạch (`0` Phí Nhận/Trả · `0` `equipmentRolls` · `0` Token Tủ Đồ Khóa):**

   * Nhận và trả nhiệm vụ tốn `0` Hoạt Lực / Tinh Lực / Thể Lực.

   * Tuyệt đối không thưởng trang bị roll ngẫu nhiên (`0` `equipmentRolls`) và giữ `outfitTokens: 0, cosmeticSilk: 0` khi Tủ Y Phục đang khóa `"Chưa Mở"`.

5. **100% Chơi Đơn (`WorldMode = 'solo'`) & Kim Tuyến Dẫn Lộ `[F]`:**

   * Từng bước (`SectQuestStepDef`) bắt buộc khai báo `guidance: { zoneId, targetKind, targetId, fallbackPosition }` để phím `[F]` vẽ sợi **Kim Tuyến Dẫn Lộ** xuyên cổng dịch chuyển tới đúng mục tiêu.

6. **Chống nhận đúp & Dọn trạng thái sạch khi rời phái:**

   * Biên lai 1 lần ghi vào `wuxiaSlice.questReceipts[questId]`, nhiệm vụ ngày/tuần dùng `RecurringSchedule` UTC+0, nhiệm vụ sám hối dùng `conditional_state`. Khi rời/phản phái, mọi nhiệm vụ nội môn đang nhận dở trong `activeQuests` được gỡ sạch tự động.

### 1.2. Kiến Trúc 6 Tầng Nhiệm Vụ Môn Phái Chuẩn (`6 Canonical Pillars`)

| Mã Tầng | Tên Tầng Nhiệm Vụ | Quy Mô Chuẩn / Phái | Chu Kỳ Lặp | Vai Trò Gameplay & Kết Nối Hệ Thống | 
| ----- | ----- | ----- | ----- | ----- | 
| **`P1_ENTRY`** | **Khảo Nghiệm Nhập Môn** | `2` nhiệm vụ (`5–6` bước) | 1 lần | Đón Tán Tu từ `foot_<sect>` lên Sơn Môn; khảo nghiệm đạo tâm + tỷ thí căn cơ `1 HP` + chọn nhánh + trao Tâm Pháp Bậc 0 (`0` CH). | 
| **`P2_RANK_AND_BRANCH`** | **Khảo Thí Thăng Phẩm & Nghi Lễ Nhánh** | `3` khảo thí bậc (`0→1→2→3`) + `0–1` lễ chuyển nhánh | 1 lần / bậc | Gắn thử thách thực chiến và quyết định giang hồ vào 3 mốc `300 / 900 / 2.000` Cống Hiến trên `SectSanctumRankCard`. | 
| **`P3_SIGNATURE_STORY`** | **Truyền Thừa Cơ Chế Đặc Trưng** | Chuỗi `3` chương | 1 lần | Dạy người chơi làm chủ và hóa giải mặt trái của `signatureMechanic` (Phật Pháp vs Lệ Khí, Thái Cực Điều Hòa...); trao Danh Hiệu Tông Sư. | 
| **`P4_COMMISSION`** | **Ủy Thác Sơn Môn & Lục Nghệ** | `3–4` nhiệm vụ | Ngày / Tuần (UTC+0) | Nối 5 NPC Sơn Môn với **Ngũ Đại Khai Thác `v3.8`**, **6 Lục Nghệ** và tuần tra ngoại vi; rẽ nhánh điều chỉnh thanh đặc trưng & Hảo Cảm NPC. | 
| **`P5_PENANCE_AND_EXIT`** | **Sám Hối Môn Quy & Đại Trận Xuất Sư** | `2` nhiệm vụ đặc biệt | Theo điều kiện / Khi rời phái | `PENANCE`: nghi thức tịnh tâm xóa phản phệ/án phạt (`0` phạt Bạc). `EXIT_RITE`: dẫn truyện vào Đại Trận 3D `SectExitTrialRuntime`. | 
| **`P6_SECRET_MANUALS`** | **Chuỗi Nhiệm Vụ Bí Kíp & Bí Tịch Ẩn Tàng** | `4–5` chuỗi (`8–9` nhiệm vụ) | 1 lần (Truyền công) | Gồm: (a) Thân Pháp & Hộ Thể, (b) Nội Công Thượng Thừa, (c) Tam Tuyệt Binh Khí Trấn Phái, (d) Mở Ấn Tàng Kinh Các `T5`, và (e) **Đại Kỳ Duyên 4 Chương mở Bí Tịch `T5` Ẩn Tàng ngoài Tàng Kinh Các**. | 

### 1.3. Đối Chiếu Khung Mẫu 6 Tầng Trên Ngũ Đại Môn Phái

| Tầng Chuẩn | Thiếu Lâm (`thieu_lam` · Live) | Võ Đang (`vo_dang` · Live) | Ngũ Độc (`ngu_doc` · Blueprint) | Đào Hoa Đảo (`dao_hoa_dao` · Blueprint) | Cái Bang (`cai_bang` · Blueprint) | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| **`P1_ENTRY`** | Vấn Phật Tâm ở Tung Dương Sơn Lộ, tỷ thí Huyền Tịch `1 HP`, chọn `Xuất Gia / Tục Gia` | Vấn Hiệp Tâm chân Võ Đang, thử tá lực đạo trường, bái Tam Thanh Điện | Thử độc chướng Miêu Cương, luyện giải dược sơ cấp, bái Thánh Điện | Vượt mê lộ Đào Hoa Lâm, khảo nghiệm Cầm/Kỳ căn bản, nhập trang | Cứu trợ dân nghèo Quân Sơn, chọn nhánh `Ô Y / Tịnh Y` | 
| **`P2_RANK_AND_BRANCH`** | La Hán Đường (`300`) → Hạ sơn hàng tà (`900`) → Thủ Tọa (`2000`) + Lễ Quy Y `Tục → Xuất` | Đạo Đồng → Hành hiệp Tương Dương → Chân Võ Chân Truyền | Luyện Cổ Đồ → Thuần phục Ngũ Tiên → Thánh Sứ Hộ Pháp | Trận Đồ Đệ → Hải ngoại kỳ duyên → Đích Truyền Đông Tà | Thăng Túi `3 → 6 → 9` Túi Trưởng Lão + Lễ chuyển Y | 
| **`P3_SIGNATURE_STORY`** | **Tảo Địa Tăng**: 3 chương *"Bồ Đề Hóa Lệ Khí"* (Phật Pháp vs Lệ Khí) | **Trương Tam Phong**: 3 chương *"Thái Cực Vô Cực"* (Chu Thiên hoàn mỹ) | 3 chương *"Vạn Độc Bất Xâm"* thuần hóa phản phệ Bản Mệnh Cổ | 3 chương *"Kỳ Môn Cầm Vận"* hòa quyện Cầm Đạo & Bát Quái | 3 chương *"Túy Ngọa Giang Hồ"* cân bằng Tửu Ý & Nghĩa Khí | 
| **`P4_COMMISSION`** | Cơm chay Điền Canh, đốn củi 3D Tung Sơn, tuần sơn độ hóa thảo khấu | Hái linh dược, pha trà đạo, đúc kiếm, hộ vệ đạo quán | Câu cá suối độc, thu độc thảo, chế thuốc cứu dân bản Miêu | Trồng linh hoa, tấu Cầm Đài / giải Kỳ Bàn, chế cơ quan | Câu cá nướng, ủ danh tửu, hộ tiêu đường bộ, dò tin chợ | 
| **`P5_PENANCE_AND_EXIT`** | Tịnh giới ở Giới Luật Viện · Phá **Thập Bát Đồng Nhân Trận** | Tĩnh tọa Tư Quá Nhai · Phá **Chân Võ Thất Tiệt Trận** | Tịnh độc Dược Đỉnh · Phá **Vạn Độc Ngũ Tiên Trận** | Phá **Cửu Cung Đào Hoa Đại Trận** rời đảo | Chịu Pháp Đao tịnh giới · Phá **Đả Cẩu Đại Trận** | 
| **`P6_SECRET_MANUALS`** | *Nhất Vĩ Độ Giang*, *Cửu Dương Lăng Già*, *Tam Tuyệt Trấn Tự*, *Dịch Cân Phạn Đồ* & **Bí Tịch Độc Bản `Tẩy Tủy Kinh` (Đạt Ma Động)** | *Thê Vân Tung*, *Chân Võ Thất Tiệt*, *Thái Cực Kiếm/Quyền*, *Thuần Dương Vô Cực* & **Bí Tịch `Tiên Thiên Thái Cực Điển`** | *Thiên Thù Vạn Độc Thủ*, *Ngũ Tiên Linh Vũ* & **Bí Tịch `Vạn Cổ Huyết Điển` (Vạn Xà Cốc)** | *Đạn Chỉ Thần Thông*, *Ngọc Tiêu Kiếm* & **Bí Tịch `Cửu Âm Phạn Văn Tổng Cương` (Phùng Mộ)** | *Đả Cẩu Bổng Tuyệt Kỹ*, *Hàng Long Chưởng* & **Bí Tịch `Kháng Long Cổ Phổ` (Hiên Viên Đài)** | 

### 1.4. Hợp Đồng Dữ Liệu TypeScript (`src/core/sect/SectQuestContracts.ts`)

```
// Pure Rule A13 contracts for modular 6-Pillar Sect Quests & Secret Manual Chains.

import type { RealmId } from '../foundation/realm'
import type { ZoneId } from '../foundation/ids'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { WuxiaRewardBundle } from '../contracts/wuxiaContent'

export const SECT_QUEST_PILLARS = [
  'entry',
  'rank_trial',
  'branch_rite',
  'signature_story',
  'commission',
  'penance',
  'exit_rite',
  'secret_manual',
] as const

export type SectQuestPillar = (typeof SECT_QUEST_PILLARS)[number]

export type SectQuestRepeatPolicy =
  | 'once_ever'
  | 'once_per_enrollment'
  | 'recurring_daily'
  | 'recurring_weekly'
  | 'conditional_state'

export type SectQuestObjectiveKind =
  | 'talk_npc'
  | 'spar_npc'
  | 'defeat_spawn'
  | 'interact_shrine'
  | 'interact_world_landmark'
  | 'submit_materials'
  | 'reach_sect_state'
  | 'complete_gathering_or_craft'
  | 'clear_exit_formation'

export interface SectQuestGuidanceTarget {
  readonly zoneId: ZoneId
  readonly targetKind: 'npc' | 'shrine' | 'landmark' | 'spawn' | 'formation_arena' | 'portal'
  readonly targetId: string
  readonly fallbackPosition?: { readonly x: number; readonly y: number }
}

export interface SectQuestStatePredicate {
  readonly minContribution?: number
  readonly minRankIndex?: number
  readonly maxRankIndex?: number
  readonly requiredBranch?: string
  readonly minSignaturePrimary?: number
  readonly minSignatureMargin?: number
  readonly minActiveSecondaryLoad?: number
  readonly minOwnedSectScrolls?: number
  readonly requiredOwnedScrollIds?: readonly string[]
  readonly minNpcAffinity?: { readonly npcId: string; readonly score: number }
  readonly minWeaponMastery?: { readonly weaponKey: WeaponMasteryKey; readonly score: number }
  readonly requireAbnormalOrPenanceState?: boolean
  readonly requireNoActiveSect?: boolean
}

export interface SectQuestRewardExtension extends WuxiaRewardBundle {
  readonly sectContributionDelta?: number
  readonly sectSignatureGaugeDelta?: number
  readonly npcAffinityDeltas?: Readonly<Record<string, number>>
  // Triggered automatically when unlockScrollId is already owned by the player (0 softlock, 0 wasted effort).
  readonly duplicateScrollFallbackReward?: {
    readonly sectContributionRefund?: number
    readonly insightCurrent?: number
    readonly combatExp?: number
  }
  readonly sectDutyTrigger?: {
    readonly dutyId: string
    readonly params?: Readonly<Record<string, unknown>>
  }
}

export interface SectQuestStepChoiceDef {
  readonly choiceId: string
  readonly labelKey: string
  readonly responseKey: string
  readonly requiresWeaponMastery?: { readonly weaponKey: WeaponMasteryKey; readonly minScore: number }
  readonly requiresOwnedScrollId?: string
  readonly wrongDoctrineRetryNodeId?: string
  readonly signatureGaugeDelta?: number
  readonly npcAffinityDelta?: { readonly npcId: string; readonly delta: number }
  readonly bonusRewards?: SectQuestRewardExtension
}

export interface SectQuestStepDef {
  readonly stepId: string
  readonly titleKey: string
  readonly descriptionKey: string
  readonly objectiveKind: SectQuestObjectiveKind
  readonly targetId: string
  readonly targetCount: number
  readonly consumeSubmittedMaterials?: Readonly<Record<string, number>>
  readonly stateGoal?: SectQuestStatePredicate
  readonly choices?: readonly SectQuestStepChoiceDef[]
  readonly guidance: SectQuestGuidanceTarget
}

export interface SectQuestDef {
  readonly questId: string
  readonly sectId: string
  readonly pillar: SectQuestPillar
  readonly repeatPolicy: SectQuestRepeatPolicy
  readonly sortOrder: number
  readonly giverNpcId: string
  readonly turnInNpcId: string
  readonly nameKey: string
  readonly summaryKey: string
  readonly requiredRealmId?: RealmId
  readonly prerequisiteQuestIds?: readonly string[]
  readonly requiredSixArtKey?: SixArtKey
  readonly minSixArtScore?: number
  readonly unlockPredicate: SectQuestStatePredicate
  readonly grantsRankClearanceIndex?: 1 | 2 | 3
  readonly steps: readonly SectQuestStepDef[]
  readonly rewards: SectQuestRewardExtension
}

```

## Phần II — Đặc Tả Đặc Thù Tâm Pháp `T5` Độc Bản: `Tẩy Tủy Kinh` (`thieu_lam_tay_tuy_kinh`)

### 2.1. Triết Lý Thiết Kế `"Đạt Ma Nhị Kinh"` (`Dịch Cân Kinh` vs `Tẩy Tủy Kinh`)

Trong kinh điển Kim Dung và phụ lục `08A / 08B`, Sơ Tổ Bồ Đề Đạt Ma diện bích 9 năm tại **Đạt Ma Động** (hậu sơn Tung Sơn Thiếu Lâm) lưu lại hai bộ vô thượng bảo điển bổ khuyết cho nhau như hai mặt Âm–Dương, Nội–Ngoại:

1. **`Dịch Cân Kinh` (`thieu_lam_dich_can_kinh` · Đã có trong Tàng Kinh Các Tầng Thượng):**

   * Hệ **`Cương` (`gang`) · `T5` (`0.28` Chu Thiên/giây)** — thiên về *hoán đổi gân cốt ngoại thể*, khuếch đại sóng chấn Phật Quang AoE `30%` và phá giáp.

   * Đòi hỏi nhánh `Xuất Gia` + `1.400` Cống Hiến, đồng thời mang tổng trọng lượng **Lệ Khí rất nặng (`2 + 3 + 2 = 7`, tương đương `105` điểm tải Lệ Khí)**.

2. **`Tẩy Tủy Kinh` (`thieu_lam_tay_tuy_kinh` · Bổ sung mới — Độc Bản Chuỗi Nhiệm Vụ Đạt Ma Động, KHÔNG bán ở Tàng Kinh Các):**

   * Hệ **`Dương` (`yang`, có nút nhánh cộng phụ `rou` Nhu hòa) · `T5` (`0.28` Chu Thiên/giây)** — thiên về *gột rửa cốt tủy, thanh lọc trọc khí & hóa giải tâm ma nội tức*.

   * **Ba giá trị chiến lược giải quyết trọn vẹn các khoảng trống hiện tại của Thiếu Lâm:**

     * **Mảnh ghép `T5 Dương` còn thiếu:** Bản sắc Thiếu Lâm là `['gang', 'yang']`, và 2/3 bộ Trấn Phái Võ Kỹ của Thiếu Lâm (*Tam Giới Quy Thiền* Đao `T5 yang` & *La Hán Bàn Nhược Chưởng* Quyền `T5 yang`) đều mang hệ **Dương**, nhưng trước đây Thiếu Lâm chưa có Tâm Pháp `T5` hệ `yang` (chỉ có *Thiếu Lâm Cửu Dương* ở `T4`).

     * **Thuốc giải Võ Chướng (`leKhiWeight = 0` + Giảm `-2` Tải Lệ Khí Hiệu Dụng):** Ba thiên phú của *Tẩy Tủy Kinh* có `leKhiWeight = 0`, và thiên phú *Tẩy Tủy Phạt Mao* trực tiếp **trừ `-2` vào tổng `activeLeKhiWeight` đang đeo** (hóa giải `30` điểm tải Lệ Khí). Nhờ đó cao tăng `Xuất Gia` có thể song tu cả *Dịch Cân Kinh + Tẩy Tủy Kinh + Kim Chung Tráo* mà không bị tràn trần `100` Phật Pháp.

     * **Cơ duyên Tối Thượng mở cho cả Đệ Tử `Tục Gia` đạt Đỉnh Đạo Tâm:** Trong khi Tầng Thượng Tàng Kinh Các khóa *Dịch Cân Kinh* với nhánh `Tục Gia`, một Đại Hộ Pháp `Tục Gia` tu đến cực hạn Phật Tâm (`phatPhapPoints = 45/45`, Bậc 3 `2.000` CH) vượt qua 4 chương khảo nghiệm *Đoạn Chấp* tại Đạt Ma Động vẫn được Tổ Sư chứng giám trao **`Tẩy Tủy Kinh`**, có được Tâm Pháp `T5 yang` chính tông và nâng sức gánh Lệ Khí thực tế của Tục Gia từ `weight 3` lên `weight 5`!

### 2.2. Bảng Thông Số Cây DAG `7` Nút & `3` Thiên Phú Thời Gian Thực Của `thieu_lam_tay_tuy_kinh`

* **Định danh:** `id: 'thieu_lam_tay_tuy_kinh'`, `manualCategory: 'heart_method'`, `sectId: 'sect_thieu_lam'`, `tier: 5`, `primaryPianxiang: 'yang'`, `chuThienPerSec: 0.28`, `enablesExchangePianxiang: false`.

* **Bìa sách Ông Đồ & VFX 3D:** `/assets/ui/wuxia-ui/xinfa/books/thieu_lam_tay_tuy_kinh.png`; hào quang chân khí bạch kim pha hổ phách ấm (`auraFlowTexPath`), ấn Phạn văn Liên Hoa Tịnh Tủy xoay chậm dưới chân khi đặt ở Ô Chủ.

| `nodeId` | Tên Tiếng Việt / Tiếng Anh | Loại · Cấp Tối Đa | Phí Tâm Đắc / Cấp | Điều Kiện Nút Trước | Chỉ Số Cộng Thẳng (`flatStats` / `pianxiang`) & Hiệu Ứng Thiên Phú (`100%` Realtime) | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| **`tltt_root`** | **Đạt Ma Diện Bích** (*Bodhidharma Wall-Gazing*) | Nút Gốc · `Lv 5` | `0` | — (`260, 40`) | Mỗi cấp: `neiLi +6, genGu +6, zhiJue +4, maxHp +145, maxMp +80, flatHpRegenPerTick +20, flatMpRegenPerTick +18`, `yang +10`. | 
| **`tltt_phat_mao`** | **Phạt Mao Hoán Mạch** (*Hair and Vessel Renewal*) | Nút Chỉ Số · `Lv 5` | `230` | `tltt_root` (`115, 155`) | Mỗi cấp: `genGu +6, maxHp +135`, `yang +6, rou +4`. | 
| **`tltt_tinh_tuy`** | **Linh Đài Tịnh Tủy** (*Pure Marrow Spirit*) | Nút Chỉ Số · `Lv 5` | `230` | `tltt_root` (`260, 155`) | Mỗi cấp: `neiLi +6, zhiJue +5, maxMp +80`, `yang +8`. | 
| **`tltt_hue_kha`** | **Đoạn Tuyết Minh Tâm** (*Snow-Severed Clarity*) | Nút Chỉ Số · `Lv 5` | `230` | `tltt_root` (`405, 155`) | Mỗi cấp: `jingJue +6, tiLi +5, maxHp +115`, `yang +6, rou +4`. | 
| **`tltt_psv_phat_mao`** | **Tẩy Tủy Phạt Mao** (`passive_tl_tay_tuy_phat_mao`) | Thiên Phú · `Lv 1` | `340` | `tltt_phat_mao` (`115, 275`) | **`leKhiWeight = 0` (Chủ/Phụ):** Mỗi nhịp `2s` hồi `2.5% MaxHP & 3.5% MaxMP`, tự thanh tẩy `1` hiệu ứng Độc/Hàn/Chảy Máu (`6s` ICD); **giảm `-2` vào tổng `activeLeKhiWeight` hiệu dụng** trong `evaluateShaolinPhatPhapGauge` (hóa giải `30` tải Lệ Khí). | 
| **`tltt_psv_linh_tuy`** | **Thiền Định Linh Tủy** (`passive_tl_thien_dinh_linh_tuy`) | Thiên Phú · `Lv 1` | `340` | `tltt_tinh_tuy` (`260, 275`) | **`leKhiWeight = 0` (Chủ/Phụ):** Khi `MP >= 40%`, bật *Nội Tủy Hộ Thể* dùng Nội Lực hóa giải `18%` sát thương nhận (`1 MP` triệt tiêu `2.5` ST, tự ngắt ở ngưỡng an toàn `< 25% MP` để không bao giờ gây kẹt Hard MP Gate của `[1] Auto`) và tăng `+14%` sát thương hệ `Dương / Nhu`. | 
| **`tltt_psv_pham_thien`** | **Phạm Thiên Tạo Hóa** (`passive_tl_pham_thien_tao_hoa`) | Thiên Phú `MainOnly` · `Lv 1` | `420` | `tltt_tinh_tuy`, `tltt_hue_kha` (`405, 275`) | **`leKhiWeight = 0` (Chỉ kích hoạt ở Ô Chủ):** Khi máu chạm `< 30% MaxHP` hoặc nhận đòn vượt `25% MaxHP`, khai mở *Phạm Âm Tịnh Thế* (`28s` CD): tạo khiên Nội Tủy `22% MaxHP` (`5s`), tỏa chấn ba Dương khí bán kính `160px` đẩy khựng kẻ địch quanh thân và tăng `+15%` Hiệu Lực Hồi Phục. | 

### 2.3. Quán Thông (`Guantong`) & Hai Tổ Hợp Áo Nghĩa (`Aoyi`) Mới Của `Tẩy Tủy Kinh`

1. **Quán Thông (`GUANTONG_CATALOG_V3`):**

   * `ruleId: 'gt_tay_tuy_shaolin'`, `mainScrollId: 'thieu_lam_tay_tuy_kinh'`, `spellGroupId: 'thieu_lam'`, `injectedEffectIds: ['tay_tuy_pham_am_hoi_mach']`, `damageBonusPct: 0.13`, `armorPenBonus: 0.08` — Khi đặt *Tẩy Tủy Kinh* ở Ô Chủ thi triển bất kỳ Võ Kỹ Thiếu Lâm nào ở `[1] Auto`, mỗi chiêu trúng đích hoàn trả `15%` Nội Lực tiêu hao (ICD `1.0s`).

2. **Đại Áo Nghĩa Độc Quyền Xuất Gia (`AOYI_CATALOG_V3`):**

   * `aoyiId: 'aoyi_thieu_lam_dat_ma_nhi_kinh'` (*"Đạt Ma Nhị Kinh · Dịch Cân Tẩy Tủy"*):

   * Yêu cầu đeo đồng thời: `['thieu_lam_dich_can_kinh', 'thieu_lam_tay_tuy_kinh']`.

   * Thưởng cộng hưởng: `bonusPianxiang: { gang: 12, yang: 12 }`, `bonusFlatStats: { genGu: 8, neiLi: 8 }`, `bonusPctStats: { allDamageBonusPct: 0.10, damageTakenReductionPct: 0.10 }`, `grantsImmunityToDebuffs: true`.

3. **Áo Nghĩa Thuần Dương Mở Cho Cả Xuất Gia & Tục Gia (`AOYI_CATALOG_V3`):**

   * `aoyiId: 'aoyi_thieu_lam_cuu_duong_tay_tuy'` (*"Lăng Già Tẩy Tủy"*):

   * Yêu cầu đeo đồng thời: `['thieu_lam_tay_tuy_kinh', 'thieu_lam_cuu_duong_cong']`.

   * Thưởng cộng hưởng: `bonusPianxiang: { yang: 14, rou: 6 }`, `bonusPctStats: { allDamageBonusPct: 0.09, damageTakenReductionPct: 0.06 }`.

## Phần III — Danh Mục Đầy Đủ `23` Nhiệm Vụ Môn Phái Thiếu Lâm Tự (`SQ-TL-01 .. SQ-TL-19D`)

### 3.1. Bảng Thực Thể, Địa Danh & NPC Tham Chiếu Đã Xác Minh Trong Codebase

| Thực Thể / Phân Khu | Định Danh Thật (`ID`) | Phân Khu (`zoneId`) & Vị Trí | Chức Năng Trong Hệ Thống Nhiệm Vụ | 
| ----- | ----- | ----- | ----- | 
| **Trạm Dịch Tung Sơn** | `npc_tram_dich` (`relay_tung_son_thieu_lam`) | `foot_thieu_lam` (`1932, 856`) | Mở đầu `SQ-TL-01` dưới chân núi và điểm tuần tra an ninh `SQ-TL-12`. | 
| **Lư Hương Đại Hùng** | `shrine_thieu_lam_dai_hung` | `sect_tung_son_thieu_lam` | Điểm dâng hương lễ Phật, tịnh tâm, quy y và thu liễm chân khí. | 
| **Vách Đá Đạt Ma Động** | `landmark_thieu_lam_dat_ma_dong` | `sect_tung_son_thieu_lam` (Khu Đạt Ma Động hậu sơn trong bundle 3D) | Điểm tương tác thánh tích diện bích 9 năm cho đại chuỗi **`Tẩy Tủy Kinh` (`SQ-TL-19A..19D`)**. | 
| **Phương Trượng Huyền Từ** | `npc_thieu_lam_huyen_tu` | `sect_tung_son_thieu_lam` (`2576, 1889`, `0` `requiredSectId`) | Lễ Nhập Môn (`SQ-TL-02`), Khảo Thí Bậc 3 (`SQ-TL-05`), Lễ Quy Y (`SQ-TL-06`), Xuất Sư (`SQ-TL-14`), Ấn chứng *Dịch Cân* & *Tẩy Tủy*. | 
| **Thủ Tọa Huyền Tịch** | `npc_thieu_lam_huyen_tich` | `sect_tung_son_thieu_lam` (`3542, 1184`, `0` `requiredSectId`) | Khảo thí căn cơ nhập môn (`SQ-TL-02`), Khảo Thí Bậc 2 (`SQ-TL-04`), Sám Hối (`SQ-TL-13`), Hộ mạch *Tẩy Tủy* (`SQ-TL-19C`). | 
| **Thủ Tọa Huyền Khổ** | `npc_thieu_lam_huyen_kho` | `sect_tung_son_thieu_lam` (`1587, 1184`, nội môn) | Khảo Thí Bậc 1 (`SQ-TL-03`), Trảm Mộc 3D (`SQ-TL-11`), Truyền công *Tam Tuyệt Trấn Tự* (`SQ-TL-17`) & Đả thông huyệt đạo (`SQ-TL-19C`). | 
| **Giáo Đầu Khổ Tuệ** | `npc_thieu_lam_kho_tue` | `sect_tung_son_thieu_lam` (`2185, 1184`, nội môn) | Thực chiến Diễn Võ Trường (`SQ-TL-03`), Trai Đường Điền Canh (`SQ-TL-10`), Tuần Sơn (`SQ-TL-12`), Khảo nghiệm *Nhất Vĩ Độ Giang* (`SQ-TL-15`). | 
| **Tảo Địa Tăng** | `npc_thieu_lam_tao_dia_tang` | `sect_tung_son_thieu_lam` (`2944, 1227`, nội môn) | 3 chương *"Bồ Đề Hóa Lệ Khí"* (`SQ-TL-07..09`), *Lăng Già Cửu Dương* (`SQ-TL-16`), *Dịch Cân Phạn Đồ* (`SQ-TL-18A..18B`) & **Người dẫn đạo `Tẩy Tủy Kinh` (`SQ-TL-19A..19D`)**. | 

### 3.2. Bảng Tổng Hợp Toàn Bộ `23` Nhiệm Vụ Thiếu Lâm Tự (6 Tầng Đầy Đủ)

| Mã NV | Tên Nhiệm Vụ | Tầng (`Pillar`) | NPC Giao → Trả | Điều Kiện Mở Khóa Cốt Lõi | Phần Thưởng & Bí Kíp Mở Khóa | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| **`SQ-TL-01`** | **Tung Sơn Vấn Tâm** | `entry` | `npc_tram_dich` → `huyen_tich` | `activeSectId === null`, không nợ án Phản Đồ | `60` Bạc, `70` Tâm Đắc (+ nhánh *Khuyên Giải* / *Chấn Nhiếp*) | 
| **`SQ-TL-02`** | **Thí Võ Định Pháp Môn** | `entry` | `huyen_tich` → `huyen_tu` | Xong `SQ-TL-01`, `activeSectId === null` | Nhập môn `Xuất Gia` / `Tục Gia`, mở **`thieu_lam_thien_tong_van_thu`**, `+50` CH | 
| **`SQ-TL-03`** | **La Hán Phá Mộc Nhân** | `rank_trial` (`0→1`) | `huyen_kho` → `huyen_kho` | Bậc `0`, `CH >= 300`, Phật Pháp `>= 45 / 30`, `>= 2` sách phái | Ấn thăng **Bậc 1**, `woodenDummyCleared`, `+4` Phật Pháp, `110` Tâm Đắc | 
| **`SQ-TL-04`** | **Hạ Sơn Phục Ác Kính Từ Bi** | `rank_trial` (`1→2`) | `huyen_tich` → `huyen_tich` | Bậc `1`, `>= innate`, `CH >= 900`, Phật Pháp `>= 70 / 40` | Ấn thăng **Bậc 2**, `140` Bạc, `160` Tâm Đắc (+ nhánh *Độ Hóa* / *Nộ Mục*) | 
| **`SQ-TL-05`** | **Đạt Ma Chứng Đạo Thủ Tọa** | `rank_trial` (`2→3`) | `huyen_tu` → `huyen_tu` | Bậc `2`, `CH >= 2000`, Phật Pháp `>= 85 / 45`, `margin >= 0` | Ấn thăng **Bậc 3**, danh hiệu `title_thieu_lam_ho_phap`, `260` Tâm Đắc | 
| **`SQ-TL-06`** | **Thế Phát Quy Y Tam Bảo** | `branch_rite` | `huyen_tu` → `huyen_tu` | Nhánh `tuc_gia`, `penance === 0` | Chuyển `tuc_gia → xuat_gia`, xóa buff rượu/mặn, trần Phật Pháp `100`, `+10` Phật Pháp | 
| **`SQ-TL-07`** | **Bụi Mờ Tàng Kinh Các** | `signature_story` (1/3) | `tao_dia_tang` → `tao_dia_tang` | Bậc `>= 1`, sở hữu `>= 2` sách Tàng Kinh Các | `+100` CH, `+8` Phật Pháp, `140` Tâm Đắc, `+15` Hảo Cảm Tảo Địa Tăng | 
| **`SQ-TL-08`** | **Lửa Tham Võ Chướng** | `signature_story` (2/3) | `tao_dia_tang` → `tao_dia_tang` | Xong `SQ-TL-07`, Bậc `>= 1` | `+160` CH, `+10` Phật Pháp, `200` Tâm Đắc, `tinh_hoa_bao_the ×1` | 
| **`SQ-TL-09`** | **Vô Tướng Từ Bi** | `signature_story` (3/3) | `tao_dia_tang` → `tao_dia_tang` | Xong `SQ-TL-08`, Bậc `>= 2` | `+260` CH, `+12` Phật Pháp, `320` Tâm Đắc, `title_thieu_lam_bo_de_vo_tuong` | 
| **`SQ-TL-10`** | **Thiện Thực Trai Đường** | `commission` (Ngày) | `kho_tue` → `kho_tue` | Phái `thieu_lam` (`recurring_daily` UTC+0) | `+65` CH, `+3` Phật Pháp, `80` Bạc, `+45` EXP `tuu_nghe` | 
| **`SQ-TL-11`** | **Tùng Lâm Trảm Mộc Tu Thiền** | `commission` (Ngày) | `huyen_kho` → `huyen_kho` | Phái `thieu_lam` (`recurring_daily` UTC+0) | `+75` CH, `+2` Phật Pháp, `90` Bạc, `+50` EXP `cong_tuong` | 
| **`SQ-TL-12`** | **Hộ Pháp Tung Dương Sơn Lộ** | `commission` (Tuần) | `kho_tue` → `kho_tue` | Phái `thieu_lam` (`recurring_weekly` UTC+0) | `+150` CH + nhánh *Bố Thí* (`+8` Phật Pháp) hoặc *Hộ Tự* (`doan_bao_thach ×2`) | 
| **`SQ-TL-13`** | **Tịnh Giới Xóa Chướng** | `penance` (Điều kiện) | `huyen_tich` → `huyen_tich` | Đang bị `le_khi_phan_phe`, `penance > 0`, hoặc khóa Tàng Kinh Các | Xóa sạch án phạt & khóa Tàng Kinh Các, hồi thẳng `+10` Phật Pháp | 
| **`SQ-TL-14`** | **Thập Bát Đồng Nhân Xuất Sư** | `exit_rite` | `huyen_tu` → `huyen_tu` | Bậc `>= 1`, `penance === 0` | Thắng `thap_bat_dong_nhan` → `lawfulExitCleared`, `title_thieu_lam_xuat_su_vien_man` | 
| **`SQ-TL-15`** | **Chiết Vi Độ Giang — Chung Minh Bất Động** | `secret_manual` (#1) | `kho_tue` → `huyen_kho` | Bậc `>= 1`, xong `SQ-TL-03` | Mở Thân Pháp **`bk_tl_nhat_vi_do_giang`** (+ tâm đắc dẫn nhập *Kim Chung Tráo*) | 
| **`SQ-TL-16`** | **Lăng Già Phạn Ảnh — Giác Viễn Di Mặc** | `secret_manual` (#2) | `tao_dia_tang` → `tao_dia_tang` | Bậc `>= 2`, xong `SQ-TL-07` | Mở Nội Công `T4` **`thieu_lam_cuu_duong_cong`** (hoặc hoàn `500` CH + `320` Tâm Đắc) | 
| **`SQ-TL-17`** | **Đạt Ma Tam Tuyệt Trấn Tự** | `secret_manual` (#3) | `huyen_kho` → `huyen_kho` | Bậc `3`, sở hữu quyển `Tuyệt` cùng hệ binh khí, Lục Binh `>= 60` | Chọn truyền thụ 1 trong 3 Trấn Phái `T5`: **`bk_tl_tam_gioi_quy_thien`** / **`bk_tl_ban_nhuoc_chuong`** / **`bk_tl_phuc_ma_thap_bat_con`** | 
| **`SQ-TL-18A`** | **Phạn Âm Dịch Cân — Thượng Tầng Hộ Kinh** | `secret_manual` (#4.1) | `huyen_tu` → `tao_dia_tang` | Bậc `3`, nhánh `xuat_gia`, Phật Pháp `>= 85`, xong `SQ-TL-09` | `+180` CH, `+6` Phật Pháp, `220` Tâm Đắc, mở niêm phong đồ hình Phạn văn | 
| **`SQ-TL-18B`** | **Phạn Âm Dịch Cân — Vô Cầu Hoán Cốt** | `secret_manual` (#4.2) | `tao_dia_tang` → `huyen_tu` | Xong `SQ-TL-18A`, nhánh `xuat_gia` | Mở Tâm Pháp `T5` **`thieu_lam_dich_can_kinh`** (hoặc hoàn `900` CH + `450` Tâm Đắc) | 
| **`SQ-TL-19A`** | **Đạt Ma Diện Bích (I) — Thạch Ảnh Cửu Niên** | `secret_manual` (#5.1) | `tao_dia_tang` → `huyen_tu` | Bậc `3` (`Xuất` & `Tục`), xong `SQ-TL-09`, Phật Pháp `>= 90` (`Xuất`) / `= 45` (`Tục`), Hảo Cảm Tảo Địa Tăng `>= 60` | Mở quyền khảo cứu vách đá `landmark_thieu_lam_dat_ma_dong`, `180` Tâm Đắc | 
| **`SQ-TL-19B`** | **Đạt Ma Diện Bích (II) — Lập Tuyết Đoạn Chấp** | `secret_manual` (#5.2) | `huyen_tu` → `tao_dia_tang` | Xong `SQ-TL-19A` | Vượt 3 câu vấn tâm Đoạn Chấp Huệ Khả, phục dựng bản rập Phạn văn *Tẩy Tủy*, `240` Tâm Đắc | 
| **`SQ-TL-19C`** | **Đạt Ma Diện Bích (III) — Tam Quan Rửa Tủy** | `secret_manual` (#5.3) | `huyen_kho` → `huyen_tu` | Xong `SQ-TL-19B` | Tiếp chiêu liên hoàn Tam Lão (`Huyền Khổ → Huyền Tịch → Huyền Từ`) ép trọc khí, `280` Tâm Đắc | 
| **`SQ-TL-19D`** | **Đạt Ma Diện Bích (IV) — Phạt Mao Tẩy Tủy** | `secret_manual` (#5.4) | `tao_dia_tang` → `tao_dia_tang` | Xong `SQ-TL-19C`, `marginValue >= 20` (`Xuất`) / `>= 15` (`Tục`) | Truyền thụ Độc Bản `T5` **`thieu_lam_tay_tuy_kinh` (`Tẩy Tủy Kinh`)**, `+450` Tâm Đắc, danh hiệu `title_thieu_lam_dat_ma_chan_truyen` | 

### 3.3. Đặc Tả Chi Tiết Tầng I → Tầng V (`SQ-TL-01 .. SQ-TL-14` — Khung Cốt Sống Sơn Môn)

#### Tầng I — Khảo Nghiệm Nhập Môn (`SQ-TL-01` & `SQ-TL-02`)

* **`SQ-TL-01` (Tung Sơn Vấn Tâm):**

  1. Hỏi thăm Trạm Dịch `npc_tram_dich` (`foot_thieu_lam`, `1932, 856`) về nạn thảo khấu cướp bóc khách hành hương.

  2. Đánh bại toán Đao Khách Giang Hồ (`spawn_thieu_lam_outer_dao_khach` ×2) ở vành đai rừng Tung Sơn; chọn **`choice_persuade`** (*Khuyên giải mở đường hoàn lương* → ghi dấu tâm từ bi `+5` Phật Pháp thưởng thêm khi quy y, `+30` Tâm Đắc) hoặc **`choice_subdue`** (*Chấn gãy binh đao răn đe* → `+40` Võ Học).

  3. Dâng hương tại `shrine_thieu_lam_dai_hung` và trình diện Thủ Tọa Giới Luật Viện `npc_thieu_lam_huyen_tich` (`3542, 1184`).

* **`SQ-TL-02` (Thí Võ Định Pháp Môn):**

  1. Trả lời 3 câu Vấn Tâm Lập Chí tại Huyền Tịch (*Học võ vị hộ sinh, bất vị tranh bá*).

  2. Tỷ thí căn cơ dừng ở `1 HP` (`spar_npc`, `stopAtHp: 1`) với `npc_thieu_lam_huyen_tich`.

  3. Bái kiến Phương Trượng `npc_thieu_lam_huyen_tu` (`2576, 1889`), xem bảng đối chiếu minh bạch và chọn nhánh:

     * **`choice_join_xuat_gia`**: Nhập Nội Viện `tl_sa_di`, `phatPhapPoints: 25` (`30` nếu chọn từ bi ở `SQ-TL-01`), trần `100`, cấm tiêu thụ vật phẩm `isAlcohol` / `isMeat`, mở lộ trình *Dịch Cân Kinh*.

     * **`choice_join_tuc_gia`**: Nhập Ngoại Viện `tl_ky_danh_de_tu`, `phatPhapPoints: 20`, trần `45`, tự do dùng Mỹ Tửu & Món Mặn, không chịu `-8%` ST Bạo *Từ Bi Giới*.

  * Trao ngay Tâm Pháp Bậc 0 **`thieu_lam_thien_tong_van_thu`**, `+50` Cống Hiến, `80` Tâm Đắc.

#### Tầng II — Khảo Thí Thăng Phẩm & Lễ Quy Y (`SQ-TL-03 .. SQ-TL-06`)

* **`SQ-TL-03` (Bậc `0 → 1` ở `300` CH — La Hán Phá Mộc Nhân):** Kiểm tra sở hữu `>= 2` sách Thiếu Lâm tại Huyền Khổ → tỷ thí thực chiến `1 HP` với Giáo Đầu Khổ Tuệ (`2185, 1184`) → mở `woodenDummyCleared = true` & thăng lên `tl_tang_nhan_la_han` / `tl_ngoai_vien_vo_si`.

* **`SQ-TL-04` (Bậc `1 → 2` ở `900` CH — Hạ Sơn Phục Ác Kính Từ Bi):** Nhận giới điệp của Huyền Tịch → hạ sơn tiêu diệt 2 đầu mục ác tặc giả danh tăng nhân tại `road_so_cap_giang_nam` (`spawn_bandit_ambush_3`) và `road_hiem_dia_tay_nam` (`spawn_road_hiem_dia_bandit_2`) → chọn **Từ Bi Độ Hóa** (`+10` Phật Pháp, `+120` Tâm Đắc) hoặc **Kim Cang Nộ Mục** (`+4` Phật Pháp, `+180` Võ Học) → thăng lên `tl_tang_luc_dat_ma` / `tl_ngoai_vien_ho_phap`.

* **`SQ-TL-05` (Bậc `2 → 3` ở `2.000` CH — Đạt Ma Chứng Đạo Thủ Tọa):** Vấn đạo không vướng Võ Chướng (`margin >= 0`) cùng Tảo Địa Tăng → trấn áp 2 đợt `spawn_thieu_lam_outer_elite` → tỷ thí chứng đạo `1 HP` cùng Phương Trượng Huyền Từ → thăng lên `tl_thu_toa_duong` / `tl_dai_ho_phap` + danh hiệu `title_thieu_lam_ho_phap`.

* **`SQ-TL-06` (Nghi Lễ Quy Y `tuc_gia → xuat_gia`):** Dâng `thanh_tam_tra: 2` tẩy trần → lễ Phật tại `shrine_thieu_lam_dai_hung` → gọi `convert_to_xuat_gia` (tự động xóa buff rượu/mặn đang có, giữ nguyên bậc `0..3` và Cống Hiến, nâng trần Phật Pháp lên `100`, cộng `+10` Phật Pháp).

#### Tầng III — Truyền Thừa Đạo Tâm Tảo Địa Tăng (`SQ-TL-07 .. SQ-TL-09`)

* **`SQ-TL-07` (Bụi Mờ Tàng Kinh Các):** Nghe Tảo Địa Tăng giảng quy luật `marginValue = phatPhapPoints - activeLeKhiWeight × 15` → lễ hương Đại Hùng Bảo Điện → dâng `thanh_tam_tra: 2` (`+100` CH, `+8` Phật Pháp, `+15` Hảo Cảm Tảo Địa Tăng).

* **`SQ-TL-08` (Lửa Tham Võ Chướng):** Mang `thong_mach_dan: 2` đi chế trụ kẻ kích động tâm ma sư huynh ở rừng ngoại vi (`spawn_thieu_lam_outer_cung_thu`) → vận công chứng minh đeo `activeLeKhiWeight >= 2` mà vẫn giữ `marginValue >= +15` trước mặt Tảo Địa Tăng (`+160` CH, `+10` Phật Pháp, `tinh_hoa_bao_the ×1`).

* **`SQ-TL-09` (Vô Tướng Từ Bi):** Tỷ thí chỉ điểm `1 HP` với Tảo Địa Tăng và kết thúc trận trong trạng thái `marginValue >= 0` (`+260` CH, `+12` Phật Pháp, `320` Tâm Đắc, danh hiệu `title_thieu_lam_bo_de_vo_tuong`).

#### Tầng IV & Tầng V — Ủy Thác Lục Nghệ/Khai Thác `v3.8`, Sám Hối & Xuất Sư (`SQ-TL-10 .. SQ-TL-14`)

* **`SQ-TL-10` (Ngày — Thiện Thực Trai Đường):** Thu hoạch nông sản từ **Nhất Bút Điền Canh (`6×5`)** chế nộp `com_chay_tinh_tam: 2` cho Khổ Tuệ (`+65` CH, `+3` Phật Pháp, `80` Bạc, `+45` EXP `tuu_nghe`).

* **`SQ-TL-11` (Ngày — Tùng Lâm Trảm Mộc Tu Thiền):** Đốn cây World 3D qua **"Chém Trùng 3 Vân Mờ Ẩn Hiện"** nộp `go_tho: 16` cho Huyền Khổ tu sửa Mộc Nhân Hạng (`+75` CH, `+2` Phật Pháp, `90` Bạc, `+50` EXP `cong_tuong`).

* **`SQ-TL-12` (Tuần — Hộ Pháp Tung Dương Sơn Lộ):** Quét thảo khấu ngoại vi + tuần tra `npc_tram_dich` → chọn *Bố Thí Lương Khô* (`luong_kho_chien_tieu: 1` → `+8` Phật Pháp, `140` Tâm Đắc) hoặc *Gia Cố Võ Bị* (`160` Bạc, `doan_bao_thach: 2`), cùng nhận `+150` CH.

* **`SQ-TL-13` (Điều kiện — Tịnh Giới Xóa Chướng):** Mở ngay khi dính `le_khi_phan_phe` hoặc án phạt → dâng hương + nộp `thanh_tam_tra: 1, than_cui: 2` tại Huyền Tịch → xóa sạch `penanceRemainingSeconds = 0`, mở `tangKinhCacFrozen = false`, hồi `+10` Phật Pháp.

* **`SQ-TL-14` (Lễ Xuất Sư Hợp Pháp):** Bái từ Phương Trượng → thắng **`Thập Bát Đồng Nhân Trận` (`thap_bat_dong_nhan`)** 3D → mở `lawfulExitCleared = true` & danh hiệu `title_thieu_lam_xuat_su_vien_man`.

### 3.4. Đặc Tả Chi Tiết Tầng VI — Năm Chuỗi Nhiệm Vụ Bí Kíp & Đại Kỳ Duyên `Tẩy Tủy Kinh` (`SQ-TL-15 .. SQ-TL-19D`)

#### Chuỗi Bí Kíp #1 (`SQ-TL-15`) — Chiết Vi Độ Giang · Chung Minh Bất Động

* **Bí kíp mục tiêu:** Thân Pháp `[Space]` **`Nhất Vĩ Độ Giang` (`bk_tl_nhat_vi_do_giang`)** & dẫn nhập yếu quyết **`Kim Chung Tráo` (`thieu_lam_kim_chung_trao`)**.

* **Điều kiện mở:** Đệ tử `thieu_lam`, Bậc `>= 1` (`SQ-TL-03` hoàn tất).

* **Điển tích & Kịch bản 3 bước:**

  1. **`step_01_reed_parable` (`talk_npc` → `npc_thieu_lam_kho_tue`):** Khổ Tuệ kể tích Tổ Sư Đạt Ma đặt chân lên một cành lau mỏng lướt qua sóng dữ Trường Giang: muốn thân nhẹ như lau thì chân khí hạ bàn phải vững như chuông đồng (*Kim Chung*).

  2. **`step_02_gather_flexible_timber` (`submit_materials` → nộp `go_than: 3` chế từ `wood_log_bamboo_lumber` cho `npc_thieu_lam_kho_tue`):** Tự tay tuyển chọn 3 thanh Trúc Mộc dẻo dai dựng đài tập khinh công bên Diễn Võ Trường.

  3. **`step_03_bell_endurance_spar` (`spar_npc` → `npc_thieu_lam_huyen_kho`, `stopAtHp: 1`):** Bước vào La Hán Đường tiếp nhận bài khảo nghiệm *"Thân Khinh Tâm Trọng"* của Huyền Khổ (vừa né đòn chấn địa vừa phản công cận chiến).

* **Phần thưởng:**

  * Mở khóa trực tiếp **`Nhất Vĩ Độ Giang` (`unlockScrollId: 'bk_tl_nhat_vi_do_giang'`)**.

  * Nếu người chơi đã đổi `bk_tl_nhat_vi_do_giang` từ Tàng Kinh Các trước đó: kích hoạt `duplicateScrollFallbackReward: { sectContributionRefund: 220, insightCurrent: 180, combatExp: 140 }`.

  * Cộng cố định `+5` Phật Pháp, `+160` Tâm Đắc (hỗ trợ điểm nút `passive_tl_hoanh_luyen_kim_chung` của *Kim Chung Tráo*), `+10` Hảo Cảm Khổ Tuệ & Huyền Khổ.

#### Chuỗi Bí Kíp #2 (`SQ-TL-16`) — Lăng Già Phạn Ảnh · Giác Viễn Di Mặc

* **Bí kíp mục tiêu:** Tâm Pháp Nội Công `T4 Dương` **`Thiếu Lâm Cửu Dương Công` (`thieu_lam_cuu_duong_cong`)**.

* **Điều kiện mở:** Đệ tử `thieu_lam`, Bậc `>= 2`, đã hoàn thành `SQ-TL-07` (quen biết Tảo Địa Tăng).

* **Điển tích & Kịch bản 3 bước:**

  1. **`step_01_missing_lankavatara_folio` (`talk_npc` → `npc_thieu_lam_tao_dia_tang`):** Tảo Địa Tăng cho biết thuở xưa Giác Viễn Đại Sư tìm thấy khẩu quyết Cửu Dương viết kẹp giữa các hàng chữ bộ *Lăng Già Kinh*, nay bản sao chép tay lưu ở tầng dưới bị đám tà tu rình mò lấy mất mảnh bìa phụ chú.

  2. **`step_02_reclaim_folio_and_quell_chill` (`defeat_spawn` → `spawn_thieu_lam_outer_cung_thu` ×2 & `spawn_thieu_lam_outer_elite` ×1 tại rừng ngoại vi `sect_tung_son_thieu_lam`):** Đánh bại toán cao thủ ngoại tà thu hồi trang bìa *Lăng Già*.

  3. **`step_03_kindle_nine_yang` (`submit_materials` `thong_mach_dan: 2` + `interact_shrine` `shrine_thieu_lam_dai_hung` → trả tại `npc_thieu_lam_tao_dia_tang`):** Uống đan dẫn hỏa, ngồi trước hương án Đại Hùng Bảo Điện quán tưởng khẩu quyết *"Tha cường do tha cường, thanh phong phất sơn cương"*.

* **Phần thưởng:**

  * Mở khóa Tâm Pháp `T4` **`Thiếu Lâm Cửu Dương Công` (`unlockScrollId: 'thieu_lam_cuu_duong_cong'`)**.

  * Nếu đã đổi trước ở Tàng Kinh Các: `duplicateScrollFallbackReward: { sectContributionRefund: 500, insightCurrent: 320 }`.

  * Cộng cố định `+8` Phật Pháp, `+180` Tâm Đắc, `+12` Hảo Cảm Tảo Địa Tăng.

#### Chuỗi Bí Kíp #3 (`SQ-TL-17`) — Đạt Ma Tam Tuyệt Trấn Tự *(Truyền Công Vũ Khí Trấn Phái `T5`)*

* **Bí kíp mục tiêu:** Chọn lĩnh ngộ **1 trong 3 bộ Võ Kỹ Trấn Phái `T5`** (`bk_tl_tam_gioi_quy_thien` Đao · `bk_tl_ban_nhuoc_chuong` Quyền · `bk_tl_phuc_ma_thap_bat_con` Côn).

* **Điều kiện mở:** Đệ tử `thieu_lam`, Bậc `3` (`tl_thu_toa_duong` hoặc `tl_dai_ho_phap`), sở hữu ít nhất 1 quyển `Tuyệt` Bậc 1 và đạt điểm Tinh Thông Vũ Khí (`Lục Binh`) tương ứng `>= 60`.

* **Tiến trình 3 bước:**

  1. **`step_01_choose_supreme_weapon_way` (`talk_npc` → `npc_thieu_lam_huyen_kho` với 3 lựa chọn chuyên tu `choices`):**

     * **`choice_tran_dao` (*Đao Đạo — Tam Giới Quy Thiền*):** Yêu cầu `dao >= 60` và đã sở hữu `bk_tl_thien_truc_tuyet_dao`.

     * **`choice_tran_quyen` (*Quyền Chưởng — La Hán Bàn Nhược Chưởng*):** Yêu cầu `quyen >= 60` và đã sở hữu `bk_tl_dai_luc_kim_cang_chuong`.

     * **`choice_tran_con` (*Côn Trượng — Phục Ma Thập Bát Côn*):** Yêu cầu `con >= 60` và đã sở hữu `bk_tl_phong_ma_truong`.

  2. **`step_02_forge_votive_offering` (`submit_materials` → nộp `tinh_luyen_thiet: 4, doan_bao_thach: 2` cho `npc_thieu_lam_huyen_kho`):** Hiến vật liệu rèn đúc trùng tu giá binh khí cổ của Đạt Ma Viện.

  3. **`step_03_master_duel` (`spar_npc` → `npc_thieu_lam_huyen_kho`, sau đó `spar_npc` → `npc_thieu_lam_kho_tue`, `stopAtHp: 1`):** Vượt qua hai trận khảo nghiệm liên hoàn trước hai vị giáo đầu nội–ngoại viện.

* **Phần thưởng theo nhánh đã chọn:**

  * Mở khóa trực tiếp bộ Võ Kỹ Trấn Phái `T5` tương ứng (`bk_tl_tam_gioi_quy_thien`, `bk_tl_ban_nhuoc_chuong`, hoặc `bk_tl_phuc_ma_thap_bat_con`).

  * Nếu người chơi đã tự dùng `1.100` CH đổi quyển đó trước: `duplicateScrollFallbackReward: { sectContributionRefund: 750, insightCurrent: 420, combatExp: 360 }` (vẫn giữ nguyên lợi thế cho hai bộ Trấn Phái còn lại ở Tàng Kinh Các).

#### Chuỗi Bí Kíp #4 (`SQ-TL-18A → SQ-TL-18B`, 2 Chương) — Phạn Âm Dịch Cân *(Bí Tịch Tầng Thượng `Dịch Cân Kinh`)*

* **Bí kíp mục tiêu:** Tâm Pháp Nội Công `T5 Cương` **`Dịch Cân Kinh` (`thieu_lam_dich_can_kinh`)** — độc quyền nhánh **`Xuất Gia`**.

* **Điều kiện mở:** Đệ tử `thieu_lam`, `branch === 'xuat_gia'`, Bậc `3` (`tl_thu_toa_duong`), `phatPhapPoints >= 85`, đã hoàn tất chuỗi 3 chương Tảo Địa Tăng (`SQ-TL-09`).

* **Chương 1 — `SQ-TL-18A`: Thượng Tầng Hộ Kinh**

  1. Phương Trượng Huyền Từ mật báo có cao thủ ngoại vực mưu đồ lẻn vào Tầng Thượng Tàng Kinh Các đánh cắp bức lụa Phạn văn *Dịch Cân* (như điển tích Tiêu Viễn Sơn — Mộ Dung Bác — Cưu Ma Trí).

  2. Tuần đêm hậu sơn đánh bại 2 toán cao thủ xâm nhập (`spawn_thieu_lam_outer_elite` ×2 tại `sect_tung_son_thieu_lam`).

  3. Dâng `thanh_tam_tra: 3` và lễ hương canh giữ kinh các cùng Tảo Địa Tăng (`+180` CH, `+6` Phật Pháp, `220` Tâm Đắc).

* **Chương 2 — `SQ-TL-18B`: Vô Cầu Hoán Cốt**

  1. Tảo Địa Tăng mở bức đồ hình các vị La Hán lễ Phật. Người chơi phải giải đúng yếu quyết hành khí ẩn sau hình vẽ (`choices`):

     * Chọn *Ép chân khí xông thẳng qua huyệt đạo theo thế tay La Hán* → Tảo Địa Tăng lắc đầu nhắc *"Có tâm cưỡng cầu ắt sinh tẩu hỏa"* (`wrongDoctrineRetryNodeId`, mời suy ngẫm chọn lại).

     * Chọn **`choice_unattached_flow` (*Buông bỏ ý niệm cầu thần công, thuận theo nhịp thở lễ Phật để kinh mạch tự co giãn hoán cốt*)** → Chính giải!

  2. Tiếp nhận trận tỷ thí ấn chứng `1 HP` cùng Phương Trượng Huyền Từ (`npc_thieu_lam_huyen_tu`).

  3. **Phần thưởng:** Truyền thụ trực tiếp **`Dịch Cân Kinh` (`unlockScrollId: 'thieu_lam_dich_can_kinh'`)** (nếu đã tự bỏ `1.400` CH đổi trước tại Tàng Kinh Các thì nhận `duplicateScrollFallbackReward: { sectContributionRefund: 900, insightCurrent: 450, combatExp: 350 }`), cộng thêm `+300` Tâm Đắc khai mở nút `tldc_thoai_cot`.

#### ĐẠI CHUỖI BÍ TỊCH ĐẶC BIỆT #5 (`SQ-TL-19A → SQ-TL-19D`, 4 Chương Sử Thi) — Đạt Ma Diện Bích · Truyền Thừa Độc Bản `Tẩy Tủy Kinh`

> **Tính chất độc bản:** `thieu_lam_tay_tuy_kinh` **không xuất hiện trong bảng đổi Cống Hiến của Tàng Kinh Các**. Đây là phần thưởng vinh dự cao nhất của môn phái Thiếu Lâm, mở cho cả bậc cao tăng **`Xuất Gia`** (`tl_thu_toa_duong`, `phatPhapPoints >= 90`) lẫn bậc đại tông sư **`Tục Gia`** (`tl_dai_ho_phap`, đạt tuyệt đỉnh `phatPhapPoints = 45/45` không tỳ vết).

##### Chương 1 — `SQ-TL-19A`: Thạch Ảnh Cửu Niên *(Bóng Đá Chín Năm Tại Đạt Ma Động)*

* **Điều kiện mở:** Đệ tử `thieu_lam`, Bậc `3`, Cảnh giới `>= innate`, hoàn thành `SQ-TL-09` (*Vô Tướng Từ Bi*), Hảo Cảm `npc_thieu_lam_tao_dia_tang >= 60`, `phatPhapPoints >= 90` (`Xuất Gia`) hoặc `phatPhapPoints >= 45` (`Tục Gia`), `penanceRemainingSeconds === 0`.

* **Tiến trình 3 bước:**

  1. **`step_01_lost_second_classic` (`talk_npc` → `npc_thieu_lam_tao_dia_tang`):** Tảo Địa Tăng tiết lộ bí ẩn lớn nhất của Thiếu Lâm: Sơ Tổ Đạt Ma để lại hai bộ kinh, *Dịch Cân* sửa hình hài gân cốt lưu ở Tàng Kinh Các, còn *Tẩy Tủy* rửa tận gốc tâm thức cốt tủy đã theo Nhị Tổ Huệ Khả thất truyền khỏi giá sách; song thần vận thật sự của kinh chưa từng rời khỏi bức vách đá nơi Tổ Sư ngồi diện bích suốt 9 năm.

  2. **`step_02_abbot_seal` (`talk_npc` → `npc_thieu_lam_huyen_tu`):** Xin thủ lệnh của Phương Trượng Huyền Từ để bước vào khu cấm địa tĩnh tu **Đạt Ma Động**.

  3. **`step_03_inspect_wall_shadow` (`interact_world_landmark` → `landmark_thieu_lam_dat_ma_dong` tại khu Đạt Ma Động `sect_tung_son_thieu_lam`):** Ngồi đối diện bức thạch ảnh in bóng Tổ Sư trên vách đá, phát hiện dưới lớp sương rêu có chín đường vân khí lưu chuyển ẩn chứa Phạn tự cổ.

* **Thưởng Chương 1:** `180` Tâm Đắc, `+4` Phật Pháp, `+10` Hảo Cảm Phương Trượng Huyền Từ.

##### Chương 2 — `SQ-TL-19B`: Lập Tuyết Đoạn Chấp *(Điển Tích Huệ Khả Đứng Tuyết Chặt Đứt Chấp Niệm)*

* **Bối cảnh:** Năm xưa Nhị Tổ Huệ Khả đứng giữa tuyết lạnh trước Đạt Ma Động chặt cánh tay chứng minh lòng cầu pháp; nay người kế thừa không cần hủy thương thân thể, nhưng phải chuẩn bị lễ vật tịnh thạch và chặt đứt **Tam Chấp** của võ giả.

* **Tiến trình 3 bước:**

  1. **`step_01_craft_rubbing_offerings` (`submit_materials` → nộp `tinh_hoa_bao_the: 1, thanh_tam_tra: 2, than_cui: 4` cho `npc_thieu_lam_tao_dia_tang`):** Chế hương trầm ấm và dịch thảo mộc giúp làm lộ vân chữ Phạn trên đá lạnh mà không xâm hại di tích.

  2. **`step_02_clear_ridge_disturbance` (`defeat_spawn` → `spawn_thieu_lam_outer_elite` ×2 tại sườn hậu sơn `sect_tung_son_thieu_lam`):** Trấn áp tà đồ quấy động linh khí quanh đỉnh Thiếu Thất.

  3. **`step_03_sever_three_attachments` (`interact_world_landmark` → `landmark_thieu_lam_dat_ma_dong` kèm 3 tầng vấn tâm `choices`):**

     * *Vấn Tâm 1 (Chấp Thắng Bại):* Chọn *"Thắng bại là bọt nước, cốt tủy thanh tịnh thì vạn chiêu tự thông"*.

     * *Vấn Tâm 2 (Chấp Cương Nhu):* Chọn *"Chí Cương dễ gãy, lấy Chí Dương ôn dưỡng Nhu tủy mới sinh sinh bất tức"*.

     * *Vấn Tâm 3 (Chấp Môn Hộ):* Chọn *"Phật pháp tại tâm chứ không kẹt ở hình tướng tóc hay áo cà sa"*.
       *(Chọn sai bất kỳ câu nào sẽ quay về đầu bước vấn tâm `wrongDoctrineRetryNodeId` để chiêm nghiệm lại, không mất vật phẩm đã nộp.)*

* **Thưởng Chương 2:** `240` Tâm Đắc, `+5` Phật Pháp, `160` Bạc.

##### Chương 3 — `SQ-TL-19C`: Tam Quan Rửa Tủy *(Tam Lão Hợp Lực Phạt Mao Hoán Mạch)*

* **Bối cảnh:** Khẩu quyết *Tẩy Tủy Kinh* đòi hỏi xả sạch trọc khí hậu thiên tích tụ trong cốt tủy. Ba vị cao tăng Đạt Ma Viện — Giới Luật Viện — Phương Trượng đích thân ra tay dùng ba luồng chưởng côn đao kình khác nhau ép trọc khí thoát ra khỏi bách hội.

* **Tiến trình 3 bước:**

  1. **`step_01_meridian_pills` (`submit_materials` → nộp `thong_mach_dan: 3` cho `npc_thieu_lam_huyen_kho`):** Phục dụng Thông Mạch Đan bảo vệ tâm mạch trước khi chịu Tam Quan.

  2. **`step_02_three_elders_gauntlet` (`spar_npc` tuần tự 3 trận `stopAtHp: 1`):**

     * Quan thứ nhất: Đấu **Huyền Khổ** (`npc_thieu_lam_huyen_kho` — Cương kình rúng động xương cốt).

     * Quan thứ hai: Đấu **Huyền Tịch** (`npc_thieu_lam_huyen_tich` — Chánh khí nghiêm mật khóa tà niệm).

     * Quan thứ ba: Đấu **Phương Trượng Huyền Từ** (`npc_thieu_lam_huyen_tu` — Từ bi chưởng lực dẫn Dương khí nhập tủy).

  3. **`step_03_seal_pure_qi` (`interact_shrine` → `shrine_thieu_lam_dai_hung`):** Tĩnh tọa thu công trước Đại Hùng Bảo Điện, cảm nhận cốt tủy nhẹ bẫng như trút bỏ lớp vỏ phàm thai.

* **Thưởng Chương 3:** `280` Tâm Đắc, `220` Võ Học (`combatExp`), `+10` Hảo Cảm Huyền Khổ, Huyền Tịch & Huyền Từ.

##### Chương 4 — `SQ-TL-19D`: Phạt Mao Tẩy Tủy · Đạt Ma Chân Truyền *(Đại Viên Mãn)*

* **Điều kiện bước cuối:** Hoàn thành `SQ-TL-19C` và duy trì tâm cảnh thanh tịnh tuyệt đối (`marginValue >= 20` với `Xuất Gia` hoặc `marginValue >= 15` với `Tục Gia`, `0` Võ Chướng).

* **Tiến trình 2 bước:**

  1. **`step_01_ultimate_spar_tao_dia_tang` (`spar_npc` → `npc_thieu_lam_tao_dia_tang`, `stopAtHp: 1`):** Dưới trăng trước Tàng Kinh Các, Tảo Địa Tăng xuất toàn lực cảnh giới Tông Sư khảo nghiệm xem luồng chân khí *Tẩy Tủy* mới thành hình của người chơi đã đạt tới độ *"chịu lực vạn cân mà nội tức vẫn êm như mặt hồ thu"* hay chưa.

  2. **`step_02_bodhidharma_transmission` (`interact_world_landmark` `landmark_thieu_lam_dat_ma_dong` → `talk_npc` `npc_thieu_lam_tao_dia_tang`):** Trở lại Đạt Ma Động dập đầu bái tạ bóng Tổ Sư, chính thức lĩnh hội trọn bộ **`Tẩy Tủy Kinh`**.

* **Phần thưởng Đại Viên Mãn:**

  * Truyền thụ độc bản Tâm Pháp `T5` **`Tẩy Tủy Kinh` (`unlockScrollId: 'thieu_lam_tay_tuy_kinh'`)**.

  * **`+450` Tâm Đắc** (mở ngay lập tức các nút nền tảng trên cây DAG `tltt_*`), **`+300` Cống Hiến**, **`+15` Phật Pháp**.

  * Mở khóa danh hiệu truyền thuyết **`title_thieu_lam_dat_ma_chan_truyen`** (*"Đạt Ma Chân Truyền"*).

## Phần IV — Lộ Trình Triển Khai Code, Ràng Buộc Save `v3` & Kiểm Thử Kiến Trúc

### 4.1. Mở Rộng An Toàn Trên `ShaolinPersistedState` & `evaluateShaolinPhatPhapGauge`

1. **Tương thích Save cũ `100%` (`shaolinPersistedStateSchema` trong `thieuLamModule.ts`):**

   * Thêm `rankTrialClearedIndex: z.number().int().min(0).max(3).default(0)` (khi đọc save cũ chưa có trường này, tự suy diễn theo `currentRankIndex` để người chơi cũ ở Bậc `1..3` không bị tụt bậc).

2. **Tích hợp giảm tải Lệ Khí của `Tẩy Tủy Kinh` (`evaluateShaolinPhatPhapGauge`):**

   * Khi tập thiên phú đang kích hoạt của người chơi chứa `'passive_tl_tay_tuy_phat_mao'`, `thieuLamModule` tính:
     

     $$
     \text{effectiveLeKhiWeight} = \max(0,\; \text{rawActiveLeKhiWeight} - 2)
     $$

   * Toàn bộ phép tính nằm khép kín 100% bên trong `src/core/sect/modules/thieu_lam/thieuLamModule.ts`, giữ sạch `0` nhánh `sectId` trong `XinfaPassiveRuntimeV34.ts` và `WuxiaQuestSystem.ts`.

### 4.2. Phân Chia 3 Đợt Triển Khai Tuân Thủ Trần QA (`<= 400 LOC` Code / `<= 700 LOC` Test)

1. **Đợt A — Tâm Pháp `Tẩy Tủy Kinh` (`thieu_lam_tay_tuy_kinh`) & Runtime Chiến Đấu V3.4 (`6` files):**

   * Thêm `thieu_lam_tay_tuy_kinh` (`7` nút DAG `tltt_*`) vào `portedXinfaDataset.json`, thêm `gt_tay_tuy_shaolin` + 2 Áo Nghĩa (`aoyi_thieu_lam_dat_ma_nhi_kinh`, `aoyi_thieu_lam_cuu_duong_tay_tuy`) vào `xinfaCatalogV3.ts`.

   * Cài đặt 3 thiên phú (`passive_tl_tay_tuy_phat_mao`, `passive_tl_thien_dinh_linh_tuy` có ngắt an toàn `>= 25% MP`, `passive_tl_pham_thien_tao_hoa` `MainOnly`) trong `XinfaPassiveRuntimeV34.ts` + giảm `-2` `activeLeKhiWeight` trong `thieuLamModule.ts`.

   * Đăng ký bìa sách Ông Đồ, Aura 3D & khóa dịch VI/EN + unit test `tayTuyKinhRuntime.test.ts`.

2. **Đợt B — Khung Mẫu Chung Nhiệm Vụ Môn Phái 6 Tầng (`SectQuestContracts` & `WuxiaQuestSystem` — `6` files):**

   * Tạo `src/core/sect/SectQuestContracts.ts`, mở rộng `MartialSectKit.ts`, `wuxiaContent.ts`, `WuxiaRewardApplier.ts` (`duplicateScrollFallbackReward`, `sectContributionDelta`, `sectSignatureGaugeDelta`, `sectDutyTrigger`) và `WuxiaQuestSystem.ts` (tiến trình đa bước, `conditional_state`, dọn nhiệm vụ khi rời phái) + `sectQuestFramework.test.ts`.

3. **Đợt C — Toàn Bộ `23` Nhiệm Vụ Thiếu Lâm Tự, Landmark Đạt Ma Động, Hội Thoại 5 Cao Tăng & UI Sơn Môn (`8` files):**

   * Tạo `thieuLamQuests.ts` (`SQ-TL-01 .. SQ-TL-14`) và `thieuLamManualQuests.ts` (`SQ-TL-15 .. SQ-TL-19D`, tách 2 file dữ liệu để mỗi file `< 360 LOC`).

   * Đặt `landmark_thieu_lam_dat_ma_dong` tại khu Đạt Ma Động trong `thieuLamZoneManifest.ts`, nối hội thoại 5 cổng trong `npcDedicatedProfiles.ts`, cập nhật nút **"Khảo Thí Thăng Phẩm \[F\]"** & **"Sám Hối Giới Luật Viện \[F\]"** trên `SectSanctumRankCard.vue` / `SectSanctumGaugeCard.vue`, khóa song ngữ `vi.json` / `en.json` (`0` ký tự `|`), và chạy xanh `thieuLamQuests.test.ts` cùng `martialSectIsolation.test.ts`.

### 4.3. Danh Sách Kiểm Tra Nghiệm Thu (`Acceptance & Edge-Case Audit Matrix`)

* **Kiểm tra Rule A13:** `tests/architecture/martialSectIsolation.test.ts` đạt `100%` xanh (`0` chuỗi `'thieu_lam'` lọt vào `src/core/quest/**` hay `src/core/combat/**`).

* **Kiểm tra Hard MP Gate trên `Thiền Định Linh Tủy`:** Khi MP giảm xuống `< 25% MaxMP`, hiệu ứng dùng MP đỡ `18%` sát thương tự ngắt dứt khoát để nhân vật không bao giờ bị hụt Nội Lực khóa chiêu `[1] Auto`.

* **Kiểm tra `duplicateScrollFallbackReward`:** Đệ tử đổi trước *Nhất Vĩ Độ Giang*, *Thiếu Lâm Cửu Dương*, *Trấn Phái Võ Kỹ* hoặc *Dịch Cân Kinh* bằng Cống Hiến rồi mới làm `SQ-TL-15..18B` sẽ nhận đủ gói hoàn Cống Hiến + Tâm Đắc mà không báo lỗi trùng sách.

* **Kiểm tra Cân Bằng Hai Nhánh Trên `Tẩy Tủy Kinh`:** Cả `Thủ Tọa Đường` (`Xuất Gia`, Phật Pháp `>= 90`) và `Đại Hộ Pháp` (`Tục Gia`, Phật Pháp `= 45/45`) đều hoàn thành trọn vẹn `SQ-TL-19A..19D` tại Đạt Ma Động, nhận được `thieu_lam_tay_tuy_kinh`, kích hoạt giảm `-2 activeLeKhiWeight`, và giữ nguyên sách nếu sau này phá `Thập Bát Đồng Nhân Trận` xuất sư.

---

## Phụ Lục Đồng Bộ `ny/v3.8-stabilization` (`2026-12-26`)

- **Cổng Kép Thăng Phẩm Môn Phái (`meetsSectRankRealm` + `rankTrialClearedIndex`)**:
  - Đồng bộ theo chính sách cân bằng `21-balance-v38-active-progression.md`: thăng lên **Bậc 1 / Bậc 2 / Bậc 3** bắt buộc thỏa đồng thời **Cảnh giới tương ứng** (`Bậc 1 = innate / Tiên Thiên`, `Bậc 2 = grandmaster / Tông Sư`, `Bậc 3 = great_grandmaster / Đại Tông Sư`) **và** hoàn thành **Khảo Thí Thăng Phẩm (`SQ-*-03 / 04 / 05`)**; đại chuỗi bí tịch 4 chương ở Bậc 3 (`SQ-TL-19A..D`, `SQ-VD-19A..D`) mở tại `great_grandmaster`.
- **Bảo Toàn 100% Ngân Lượng Biên Lai (`bypassDailySilverCap`)**:
  - Đồng bộ `SectQuestEvaluator.ts` với `WuxiaQuestSystem.ts` trên `ny/v3.8-stabilization`: mọi nhiệm vụ môn phái hữu hạn có biên lai (`once_ever`, `once_per_enrollment`, `recurring_daily`, `recurring_weekly`) đều bảo toàn 100% Bạc thưởng độc lập với trần farm Bạc ngày (`dailyGeneralEarned`); riêng nhiệm vụ `conditional_state` lặp không giới hạn không vượt trần.
