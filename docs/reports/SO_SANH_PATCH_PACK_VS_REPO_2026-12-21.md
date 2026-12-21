# SO SÁNH GÓI PATCH v3.4 (P1→P6) VỚI CODE HIỆN TẠI — 2026-12-21

**Nguồn so sánh:** `C:\Users\hnkm0\Downloads\hiep-khach-hanh-v34-audit-patch-pack`
**Đích:** `E:\HiepKhachHanh` · nhánh `master` · HEAD `843c99f` · working tree 94 file dirty
**Phương pháp:** parse từng khối `FILE: / <<<<<<< SEARCH / ======= / >>>>>>> REPLACE`, so khớp
nguyên văn với file hiện tại (chuẩn hoá CRLF + trailing space). Không áp gì.

---

## 0. KẾT LUẬN NGẮN

**Gói patch chính là nguồn của đợt sửa dở trong working tree.** 174/175 khối "đã áp" chỉ tồn
tại ở working tree, không có trong HEAD. Nghĩa là P1→P4 + rescue R3-A đã được áp một phần,
chưa commit; P5-A, P5-B, P6 thì chưa áp.

| Trạng thái | Số khối (unique) |
|---|---|
| APPLIED — đã có trong code | 175 |
| APPLICABLE — khớp, chưa áp | 115 |
| APPLICABLE_INDENT — khớp sau khi bỏ thụt lề | 2 |
| CONFLICT — không khớp | 12 |
| **Tổng** | **304** (trên 114 file đích) |

---

## 1. BẢNG THEO TỪNG ĐỢT

| Đợt | APPLIED | APPLICABLE | CONFLICT |
|---|---|---|---|
| `01_P1_from_keep` | 32 | 7 | 5 |
| `02_P2_from_keep` | 56 | 4 | 0 |
| `03_P3_from_keep` | 52 | 7 | 2 |
| `04_P4_from_keep` | 35 | 8 | 3 |
| `05A_P5A_from_keep` | 0 | 63 (+2 indent) | 0 |
| `05B_P5B_audio_manifest_i18n` | 0 | 19 | 0 |
| `06_P6_ui_ascii_and_regression` | 1 | 6 | 2 |
| `optional_rescue/rescue_P5A_R3A` | 2 | 0 | 0 |
| `patch_p3_langba_fix` | 1 | 1 | 0 |

Đọc bảng: P1→P4 gần như đã áp xong (còn 26 khối chưa áp + 10 xung đột). P5-A (65 khối) và
P5-B (19 khối) **chưa áp gì**. P6 gần như chưa áp.

---

## 2. MƯỜI FILE ĐÃ ĐỔI ĐƯỜNG DẪN

29 khối trong gói trỏ vào đường dẫn cũ, file đã chuyển chỗ. Đã map lại để so:

| Đường dẫn trong patch | Đường dẫn hiện tại |
|---|---|
| `src/components/v3/tamPhapViewModel.ts` | `src/components/progression/tamPhapViewModel.ts` |
| `src/components/v3/voHocViewModel.ts` | `src/components/progression/voHocViewModel.ts` |
| `src/components/world/ConsignmentMarketTab.vue` | `src/components/profession/ConsignmentMarketTab.vue` |
| `src/components/world/ConsignmentPostForm.vue` | `src/components/profession/ConsignmentPostForm.vue` |
| `src/components/world/DungeonBestiaryPanel.vue` | `src/components/dungeon/DungeonBestiaryPanel.vue` |
| `src/components/world/DungeonRunTab.vue` | `src/components/dungeon/DungeonRunTab.vue` |
| `src/components/world/QuestJournalTab.vue` | `src/components/jianghu/QuestJournalTab.vue` |
| `src/components/world/RewardOffersTab.vue` | `src/components/dungeon/RewardOffersTab.vue` |
| `src/components/world/equipmentUiHelpers.ts` | `src/components/equipment/equipmentUiHelpers.ts` |
| `src/components/world/merchantAppraisalHelpers.ts` | `src/components/equipment/merchantAppraisalHelpers.ts` |

Nếu áp bằng `apply.py` nguyên bản, 29 khối này sẽ báo thiếu file. Cần sửa đường dẫn trong
patch trước khi áp.

---

## 3. MƯỜI HAI XUNG ĐỘT — PHÂN LOẠI

### 3.1 Nhóm A — đã áp rồi, chỉ khác marker (3 khối)

| File | Vì sao conflict |
|---|---|
| `KyNgoWave6gThaiHuyen.test.ts` (2 khối) | Code đã đổi 10→50 nhưng thiếu chữ `(R3-A)` trong tiêu đề test và comment. Ngoài ra regex `forbiddenNumbers` chưa thêm `< ?50|<= ?49`. |
| `KyNgoWave6gThaiHuyen.test.ts` (khối 2) | Như trên, cộng thêm phần `forbiddenNumbers` bị lệch. |

→ Không phải lỗi áp. Chỉ thiếu marker. Có thể bỏ qua hoặc vá tay.

### 3.2 Nhóm B — đã áp, nhưng patch viết theo bản cũ (4 khối)

| File | Vì sao conflict |
|---|---|
| `SessionCoordinatorBootstrap.ts` | Khối `skipStrictValidation` đã áp (dòng 204-210 có gate C0-B5). Nhưng repo còn thêm `execEnsureValidRestoredSessionSpawn` nên import list khác. |
| `SessionCoordinator.ts` | `execResumeSessionFromBackground` đã import (dòng 43). |
| `FirebaseCloudSaveService.ts` | `pendingInFlightMetaByUserId` đã có (dòng 72, 276-277). |
| `useWorldTransitionDirector.ts` | Chỉ có `armTravelDepartureProtection(0)` ở `finishCurtain` (dòng 134). Phần gọi `(2.5)` trong `requestBoatTravel` / `requestDirectZoneTravel` / `requestRelayTravel` **chưa áp** — đây là phần thật sự còn thiếu. |

→ Nhóm này: 3 khối đã xong, 1 khối còn thiếu thật (arming 2.5s khi rời vùng).

### 3.3 Nhóm C — HAI LỖI CHẶN TÔI ĐÃ BÁO, ĐÂY LÀ NGUYÊN NHÂN

**`src/services/save/slices/v3KernelSlices.ts`** — khối P1 định nghĩa `validateXinfaV3Slice`,
đúng hàm đang thiếu gây TS2305. Không khớp chỉ vì **một dấu cách**:

```
patch: `xinfaV3.${i.path.join('.')}:${i.message}`
repo : `xinfaV3.${i.path.join('.')}: ${i.message}`
```

→ Sửa 1 ký tự trong patch là khối này áp được, và lỗi TS2305 biến mất. Đây là **cách sửa
đúng** cho lỗi 1.2 trong báo cáo trước (tốt hơn cách A/B tôi đề xuất: nó còn thêm
`normalizeBodyChaptersV3State` vào validator `bodyChaptersV3`, đúng ý tác giả).

**`src/core/world-combat/WorldLangBaStanceHelper.ts`** — 3 khối conflict:

- 2 khối từ `03_P3` và `04_P4` có **văn bản patch bị hỏng** khi dán từ Google Keep:
  phần SEARCH chứa luôn cả REPLACE, có ký tự lạ `\vert{}`, `=======` nằm giữa dòng.
  `apply.py` không thể khớp. Đây là lý do `safePt` bị khai báo hai lần: khối đầu (refund)
  đã áp, khối sau (VFX) không áp được.
- `patch_p3_langba_fix.txt` là **bản sạch** của đúng hai khối đó: khối 1 đã APPLIED,
  khối 2 (stepSeq / fromX / fromY) đang APPLICABLE. **Áp khối 2 là hết parse error và hết
  lỗi VFX from/to trùng.**

### 3.4 Nhóm D — test chưa cập nhật theo code (1 khối)

**`src/core/world/WorldTravelSystem.test.ts`** — P4 muốn `BOAT_HARBOR_ZONE_IDS` có 4 zone
(thêm `DAO_HOA_ZONE_ID`), và dùng `resolveZoneBoatDockPoint(harborZone)`. Code nguồn đã có
`'sect_dao_hoa_dao'` (dòng 16), và `DAO_HOA_ZONE_ID` chính là `'sect_dao_hoa_dao'`
(`src/data/maps/zoneIds.ts:7`). Nhưng test vẫn expect 3 zone → đây là test fail tôi đã báo.
Khối patch này áp được nếu bỏ qua phần import `resolveZoneBoatDockPoint` (kiểm tra xem test
đã import chưa).

---

## 4. BA LỖI LOGIC LÀ LỖI CỦA CHÍNH GÓI PATCH

Quan trọng: ba lỗi logic tôi báo trước đây **không phải do áp sai** — chúng nằm trong
nội dung patch, đã được áp nguyên văn:

| Lỗi | Khối patch | Trạng thái |
|---|---|---|
| `dispatchM2Action.ts` dùng `MERIDIAN_IDS.find` / `ORGAN_IDS.find` → sai thứ tự tuần tự | `02_P2` | APPLIED nguyên văn |
| `SkillDamageFormulaPreview.ts` đọc `maxDrops`, `perDropPowerRatio`, `sameTargetDecay*` (không tồn tại) | `03_P3` | APPLIED nguyên văn |
| `WorldCombatRuntime.ts:342` telemetry `skill_cast` thiếu `element` | `03_P3` | APPLIED nguyên văn |

Nghĩa là: áp gói patch xong vẫn còn 3 lỗi logic này. Chúng cần sửa trong **patch** hoặc sửa
tay sau khi áp. Ghi chú: `onContinuousChannelCastCycle` xuất hiện ở 5 khối — 3 ở
`WorldLangBaStanceHelper` (conflict, hỏng), 1 ở `WorldCombatCastHelper` (applied),
1 ở `WorldCombatChannelHelper` (applied).

---

## 5. CÒN CHƯA ÁP — 117 KHỐI KHẢ DỤNG

### 5.1 P1→P4 còn 26 khối chưa áp

- **P1 (7):** `SimulationTicker.ts` (`resetRuntime`), `SessionRestHelper.ts`
  (`UnifiedRestCommandResult`), `SaveCoordinator.ts` (nhánh `professionEconomy`),
  `FirebaseCloudSaveService.ts` (`casQuarantinedEpochByUserId`),
  `useWorldViewportMount.ts` (`isCloudOnlySaveMode`), `SessionRestoreHelper.ts`
  (`wuxiaContent`), `SessionCoordinatorBootstrap.ts` (`execResetRestoredSessionToHomeIsland`).
- **P2 (4):** `SixArtsHomesteadModule.ts` (`play_cam_dai`), `CompactRealmCaps.ts`
  (`getRealmCompactBudget`), `XinfaDeck.ts` (`getMaxSubScrollSlots`),
  `SessionCoordinatorHelpers.ts` (import `SIX_ARTS_HOMESTEAD_MODULE_ID`).
- **P3 (7):** `wuxiaCombatBridge.ts`, `SessionCoordinatorBootstrap.ts` (2 khối),
  `WorldCombatRuntime.ts` (2 khối: `tryAvoidIncomingThreat`, respawn),
  `WorldSkySwordBarrageHelper.ts`, `WorldTimedStatusSystem.ts` (`cleanseSlowAndPoison`).
- **P4 (8):** `LocalKyNgoDirectorStub.ts` (grace), `WorldCombatEnemyAi.ts` (4 khối),
  `WorldCombatPlayerOps.ts` (2 khối), `Ws3dWorldHost.ts` (`cachedBoatSeq`).

Đáng chú ý: nhiều khối P3/P4 chưa áp nằm trên **file đang dirty** — tức đợt áp trước bị dừng
giữa chừng, không phải áp trọn một đợt.

### 5.2 P5-A: 65 khối, chưa áp gì

Trải trên 24 file: `DungeonBestiaryPanel.vue`, `DungeonRunTab.vue`, `RewardOffersTab.vue`,
`QuestJournalTab.vue`, `ConsignmentMarketTab.vue`, `ConsignmentPostForm.vue`,
`useWorldKyNgoController.ts`, `AchievementSystem.ts`, `ConvoyEscortRuntime(.test).ts`,
`DungeonArenaRuntime(.test).ts`, `EquipmentSystem.ts`, `InventoryBagCatalog.ts`,
`KhaiKhoangMatch3Engine.ts`, `KyNgoRewardApplier.ts`, `LocalKyNgoDirectorStub.ts`,
`LocalConsignmentMarket.ts`, `MingJiSystem(.test).ts`, `SessionWorldActivityActions.ts`,
`WuxiaRewardApplier.ts`, `mountCatalog.ts`, `wuxiaStoryQuests.ts`.

### 5.3 P5-B: 19 khối, chưa áp gì

`kyNgoSfxCatalog.ts` (6), `khaiKhoangAudio.ts` (4), `DungeonArenaHudPill.vue` (2),
`WorldAmbientAudioController.test.ts` (4), `v3MartialSkillsCatalog.ts` (2),
`WuxiaAudioBridge.test.ts` (2), `locales/vi.json` (4), `locales/en.json` (4),
`DungeonAndBestiaryNoCheat.test.ts` (2), `ws3dTransientKyNgoActorHelper.ts` (2),
`KyNgoAmbientToast.vue` (4), `KyNgoWave6gUi.test.ts` (2), `KyNgoEngine.test.ts` (2),
`kyNgoManualExclusivity.test.ts` (2).

### 5.4 P6: 6 khối khả dụng + 2 conflict

Cùng nhóm file với P5-B, cộng `KyNgoWave6gThaiHuyen.test.ts`.

---

## 6. ĐỐI CHIẾU VỚI BÁO CÁO LỖI TRƯỚC

| Lỗi tôi đã báo | Nguyên nhân thật | Cách xử lý |
|---|---|---|
| `WorldLangBaStanceHelper.ts` `safePt` khai báo 2 lần (parse error) | Khối VFX của P3/P4 hỏng văn bản khi dán từ Keep, không áp được | Áp khối 2 của `patch_p3_langba_fix.txt` (đang APPLICABLE) |
| `SaveCoordinator.ts` import `validateXinfaV3Slice` không tồn tại | Khối P1 ở `v3KernelSlices.ts` lệch 1 dấu cách nên không áp | Sửa 1 ký tự trong patch rồi áp |
| `dispatchM2Action.ts` sai thứ tự tuần tự | Lỗi trong nội dung P2 | Sửa patch hoặc sửa tay |
| `SkillDamageFormulaPreview.ts` đọc field không tồn tại | Lỗi trong nội dung P3 | Sửa patch hoặc sửa tay |
| `WorldCombatRuntime.ts:342` thiếu `element` | Lỗi trong nội dung P3 | Sửa patch hoặc sửa tay |
| `WorldLangBaStanceHelper.ts` VFX from/to trùng | Cùng khối VFX hỏng | Như trên |
| `WorldTravelSystem.test.ts` fail (3 vs 4 zone) | Code nguồn đã đổi, test chưa cập nhật; khối P4 chưa áp | Áp khối P4 (sau khi kiểm tra import `resolveZoneBoatDockPoint`) |
| `v3KernelSlices.ts` import `normalizeBodyChaptersV3State` không dùng | Khối P1 chưa áp nên import thừa | Tự hết khi áp khối P1 |
| 22 lỗi QA complexity/LOC | Do P1→P4 thêm code vào file gần trần | Không liên quan patch; phải tách file/hàm |
| `asciiComments` fail (`WuxiaCard's`) | Không liên quan patch | Sửa comment |
| `presentationAuthorityBoundary` fail (`performance.now`) | Không liên quan patch | Sửa `BodyNguKhiFigure.vue` |
| `ws3dRenderPerfInvariants` fail (PNG 691 KB) | Không liên quan patch | Nén PNG |
| `SliceACombatAndBossOverhaul` fail (925 vs 920) | Do P3 `applyEnemyHazardVitalsDamage` thêm mitigation | Cập nhật test hoặc soát công thức |

---

## 7. THỨ TỰ ĐỀ XUẤT KHI QUAY LẠI

1. Sửa 10 đường dẫn cũ trong patch (mục 2).
2. Sửa 1 dấu cách trong khối P1 `v3KernelSlices.ts` → áp → hết TS2305.
3. Áp khối 2 của `patch_p3_langba_fix.txt` → hết parse error `safePt`.
4. Áp phần còn thiếu của P4 `useWorldTransitionDirector.ts` (arming 2.5s).
5. Áp khối P4 `WorldTravelSystem.test.ts` (sau khi thêm import `resolveZoneBoatDockPoint`).
6. Sửa 3 lỗi logic trong patch (mục 4) trước khi áp phần còn lại.
7. Áp nốt 26 khối P1→P4 còn thiếu.
8. Áp P5-A (65), P5-B (19), P6 (6+2).
9. Chạy lại `npm run verify`.

---

## PHỤ LỤC — SỐ LIỆU THÔ

```
PATCH FILES: 10   RAW BLOCKS: 336   UNIQUE BLOCKS: 304
UNIQUE TARGET FILES: 114   DIRTY FILES: 94

UNIQUE STATUS: APPLICABLE 115 | CONFLICT 12 | APPLIED 175 | APPLICABLE_INDENT 2

APPLIED blocks: in HEAD = 1 | only in working tree = 174
files where applied-only-in-WT: 75
```
