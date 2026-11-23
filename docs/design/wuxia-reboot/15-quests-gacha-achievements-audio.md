# Chương #15 — Nhiệm Vụ Võ Lâm, Gacha Ngoại Trang, Thành Tựu × Danh Hiệu & Âm Thanh

- **Trạng thái:** ✅ Đã chốt — `v2.3 — Code-Aligned` (`2026-11-21` — bổ sung hệ thống `5` Tầng Nhiệm Vụ Võ Lâm tại [15a-wuxia-quest-lines.md](./15a-wuxia-quest-lines.md), khóa danh mục `20` file Audio `6b238796`, Gacha Ngoại Trang Full Model Swap `70/20/7.5/2.2/0.3%`, giữ Danh Hiệu, kích hoạt `AchievementSystem`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/quest/{QuestSystem,NpcInteractionAuthority}.ts`, `src/core/quest/receipt/ProgressReceiptLedger.ts`, `src/core/quest/recurring/RecurringSchedule.ts`, `src/core/companion/*` *(xóa bỏ hoàn toàn)*, `src/core/achievement/{AchievementSystem,AchievementEvaluator,AchievementPersistence,AchievementRegistry}.ts`, `src/core/title/PlayerTitleTypes.ts` & `TitleCabinetDialog.vue` *(giữ nguyên Danh Hiệu)*, `src/presentation/audio/{audioAssetWiring,ambientAudioDriver,combatAudioBinding,uiAudioBinding,dongFuMusicCatalog}.ts`

---

## 1. Hệ Thống Nhiệm Vụ Võ Lâm Mới & Gỡ Ràng Buộc Trong `NpcInteractionAuthority.ts`

- **Giữ lại 3 nền tảng kỹ thuật sạch từ `master` (sửa đúng đường dẫn thư mục):**
  1. **`NpcInteractionAuthority.ts` (`F-NPCQ-1`):** Một nguồn chân lý duy nhất quyết định phím tương tác `[E]` và hội thoại/dịch vụ khả dụng tại NPC.
  2. **`src/core/quest/receipt/ProgressReceiptLedger.ts`:** Biên lai bền vững chống nhận thưởng trùng khi tải lại save.
  3. **`src/core/quest/recurring/RecurringSchedule.ts`:** Nhiệm vụ lặp lại Ngày / Tuần neo trên `utcDayBucket` và `utcWeekBucket`.
- **Dọn sạch hardcode Tu Tiên trong `NpcInteractionAuthority.ts:20-78`:** Audit phát hiện file này đang gắn cứng 13 alias NPC cũ (`CANONICAL_NPC_ID_BY_ALIAS`), `HOME_SECT_LIST = ['ngu_uan', 'kiem_tong', 'tran_nhac']`, 12 quest ID (`mq_03..12`, `h_04..05`), và cờ `flag_thai_huyen_pathway` / `flag_home_sect_*`. Phải tách toàn bộ sang bảng dữ liệu mới kết nối với **Bản đồ Thế Giới mới (Chương #2)**, **5 Nghề Ngũ Hành (Chương #14)** và **Môn Phái Kim Dung (Chương #17)** (*bỏ sạch chuỗi `MQ-01..15` Vô Danh Thôn*).
- **Hệ Thống `5` Tầng Nhiệm Vụ Chính Thức:** Toàn bộ thiết kế chi tiết cho **Chính Tuyến (`WQ-01..20`, `4` Hồi)**, **Nhiệm Vụ Phụ Duy Nhất (`UQ-01..10`, `1` lần / đời có rẽ nhánh)**, **Kỳ Ngộ Ngẫu Nhiên (`RQ-COM-*` & `RQ-LEG-*`, có anti-exploit & Pity)**, **Môn Phái & `5` Nghề (`SQ-SECT-*` / `PQ-*`)** và **Lặp Ngày/Tuần theo Phe (`DQ-*` / `WK-*`)** xem tại **[Phụ Lục 15A — 15a-wuxia-quest-lines.md](./15a-wuxia-quest-lines.md)**.

---

## 2. Xóa Toàn Bộ Đồng Hành (`59` File) → Gacha Ngoại Trang Chạy `Server RPC`

- **Gỡ bỏ hoàn toàn hệ Đồng Hành (`src/core/companion/*`, `59` file `src/` liên đới):**
  - Không chỉ xóa `CompanionCombat`, `CompanionGifts`, `CompanionAvailability`, `CompanionProgression`, `work/*`, mà phải tháo hết các điểm neo sống trong `WorldCombatSettlement.ts:9,274` (`issueCompanionGifts`), `GameManagerCompanionOps.ts`, `GameManagerCompanionWorkOps.ts`, `GameManagerBattleRewardOps.ts`, `GameManagerRealmAdvanceOps.ts`, `PartyFormation.ts`, `BattleLootSystem.ts`, và **7 validator save** (`validateCompanionAndSkillEntries.ts`…). Nhân vật hành tẩu cùng **Thần Binh (Chương #13)** và người chơi Online (Chương #16).
- **Chuyển sang Gacha Ngoại Trang (`Outfit Gacha — Full Model Swap`, Đã Chốt Thông Số `2026-11-21`):**
  - **Hình thức thể hiện:** **Đổi trọn bộ Model / Sprite 8 hướng nhân vật** *(không tách lẻ từng bộ phận Y Phục / Mũ / Phi Phong / Binh Khí để tránh vỡ khớp asset)*.
  - **Bảo mật Server-Authoritative:** Kế thừa toán học pity từ `CompanionGacha.ts`, nhưng **tuyệt đối KHÔNG chạy `Math.random()` ở client như `CompanionGacha.ts:64-108`**! Mọi lượt quay gọi **Supabase Postgres RPC (`server-authoritative`)**, lưu ở tầng Tài khoản, **0 chỉ số P2W**.
  - **Thông số đã chốt:**
    - **5 Phẩm chất Ngoại Trang:** *Phàm (`70%`)* — *Huyền (`20%`)* — *Địa (`7.5%`)* — *Thiên (`2.2%`)* — *Tuyệt Thế (`0.3%`)*.
    - **Bảo hiểm (`Pity`):** Mốc **`30` lượt** chắc chắn tối thiểu **Địa phẩm+**; mốc **`90` lượt** chắc chắn **Thiên phẩm+**; mốc **`180` lượt** bảo hiểm **Tuyệt Thế**.
    - **Quay trùng & Tiền tệ:** Trùng model tự quy đổi thành **Tơ Gấm (`Cosmetic Silk`)** để đổi thẳng bộ Ngoại Trang chỉ định trong Tủ Gấm; dùng **Lệnh Bài Ngoại Trang** tách biệt hoàn toàn khỏi Ngân Lượng nghề nghiệp.

---

## 3. Nối Dây `AchievementSystem` (Đang Ngủ Đông) & Giữ Nguyên Hệ `Danh Hiệu`

- **Phát hiện quan trọng khi audit `master`:** `src/core/achievement/AchievementSystem.ts:18` đang ở trạng thái **`Dormant`** — **chưa có BẤT KỲ caller nào** trong `GameManager`, `App.vue`, `SaveSystem`, `stores/` hay `components/` từng khởi tạo, nạp hoặc lưu biên lai thành tựu (`WorldAchievementToast.vue` chỉ là toast trình diễn dùng tạm cho quest)!
- **Quyết định v2:**
  1. **Kích hoạt & nối dây thật cho `AchievementSystem.ts` / `AchievementEvaluator.ts` / `AchievementPersistence.ts`** vào `GameManager` và Save `v100+`; xóa sạch danh mục thành tựu Tu Tiên cũ (`formation_companion_assigned`, `technique_rank_reached` 1:1…) và xây mới **100% Thành Tựu Cao Võ** (4 Đại Cảnh, 5 Nghề Ngũ Hành, Cướp/Hộ Tiêu, Môn Phái Kim Dung, Minh Ký, Gacha Ngoại Trang).
  2. **Giữ nguyên hệ thống `Danh Hiệu` (`PlayerTitleTypes.ts` & `TitleCabinetDialog.vue` — Quyết định D):** Tái sử dụng trọn vẹn hạ tầng Danh Hiệu, gắn mở khóa với Thành Tựu Võ Lâm mới & Môn Phái, lưu đồng bộ cùng tài khoản.

---

## 4. Âm Thanh (`src/presentation/audio/*`): Sửa Lỗi `'audio-combat'` & Khảo Sát Asset `6b238796`

- **Sửa 2 lỗi âm thanh phát hiện từ audit `master`:**
  1. **`audioAssetWiring.ts:18-26`:** Hiện `ROUTE_AUDIO_BUNDLES` ánh xạ `home: ['audio-core']` và `combat: ['audio-core', 'audio-combat']`. Nếu xóa route `'combat'` khi dọn Turn Battle mà không chuyển `'audio-combat'` sang **`'home'` (hoặc nạp lười khi bắt đầu vào giao tranh 2.5D)** thì toàn bộ SFX chiến đấu sẽ không bao giờ được tải!
  2. **`combatAudioBinding.ts:26-49,116`:** Hiện đang lắng nghe hàng loạt event của Turn Battle & Tu Tiên cũ (`turn_ready`, `combat_scene_exit`, `proc_reflect`, `proc_on_hit`, `combat.thetu.reflect`, `combat.phaptu.proc`, `tribulation_lightning`, `cultivation` toggle). Phải viết lại listener bám vào **event thực chiến 2.5D của `WorldCombatRuntime.ts`**, vẫn giữ chặt nguyên tắc `muted = zero fetches` và tách `dongFuMusicCatalog.ts` ra widget HUD chung (Chương #4).
- **Kiểm kê thực tế `20` file Audio sẵn có từ kho asset `6b238796` (`art-output/asset-vault-pilot-20261118/vertical-slice-kit/audio/`):**
  1. **`12` file Ambient (`ambient/*.wav`) — ánh xạ trực tiếp 5 Nghề Ngũ Hành & Thế Giới 2.5D:**
     - *Kim (Lò Rèn Thiết Tượng):* `Burning.wav`
     - *Mộc (Rừng / Nông Điền Lâm Nông):* `Bamboo01.wav`, `dayForest.wav`, `Bird01.wav`
     - *Thủy (Suối / Y Quán Y Sư):* `Lake01.wav`
     - *Hỏa (Bếp / Tửu Quán Trù Sư):* `Cooking01.wav`, `Drink01.wav`
     - *Thổ (Tiêu Cục / Ngựa / Thú Cưỡi):* `Horse01.wav`
     - *Môi trường & Dẫn Lộ Phong Ảnh (`Guiding Wind`):* `wind01.wav`, `RainFallMedium.wav`, `ambient_Scene005.wav`, `ambient_Scene031.wav`
  2. **`8` file Bước Chân (`footstep/*.wav`) — nối trực tiếp theo loại địa hình đi bộ (Map Studio):**
     - `Grass_Audio00.wav` (*cỏ*), `Road00.wav` (*đường đá/quan đạo*), `Leaves00.wav` (*lá rừng*), `Snow00.wav` (*tuyết*), `IsWater00.wav` & `IsWater01.wav` (*lội nước*), `HObject00.wav` (*sàn gỗ/vật thể*), `ST00.wav` (*đá bậc*).
  3. **Hạng mục cần sản xuất/chọn thêm khi lên Đợt 5:** Bộ nhạc nền Võ Lâm (`BGM` thành trấn / sơn môn / giao tranh) và SFX chiêu thức 2.5D nối qua `combatAudioBinding.ts`.
