# BÁO CÁO LỖI REFACTOR ĐANG DỞ — 2026-12-21

**Trạng thái:** chưa sửa gì. Báo cáo để xử lý sau.
**Repo:** `E:\HiepKhachHanh` · nhánh `master` · HEAD `843c99f`
**Working tree:** 94 file đã sửa (chưa commit), +3507 / −2600 dòng; 5 mục untracked.
**Mtime đợt sửa cuối:** 2026-12-21 08:53–08:56.

## Tóm tắt

`npx vue-tsc --build --force` fail: **9 dòng lỗi trên 5 file**. `npm run verify` chết ngay ở
type-check nên lint / test / build phía sau chưa từng được xác nhận cho đợt refactor này.

Trong 7 lỗi có:

- **2 lỗi chặn runtime** (parse error + import không tồn tại) — không phải nợ kỹ thuật.
- **2 lỗi sai logic thật** — sẽ sống sót qua type-check nếu chỉ sửa cho hết đỏ.
- **1 lỗi logic nhẹ** (VFX from/to trùng nhau).
- **2 nợ kỹ thuật thuần** (thiếu field hợp đồng kiểu, import thừa).

---

## 1. LỖI CHẶN RUNTIME

### 1.1 `src/core/world-combat/WorldLangBaStanceHelper.ts:224` + `252` — PARSE ERROR

`safePt` khai báo hai lần trong cùng scope (khối mới thêm ở 222-226, khối cũ ở 252 vẫn còn).

Bằng chứng:

```
npx vitest run src/core/world-combat/WorldCombatRuntime.test.ts
[PARSE_ERROR] Identifier `safePt` has already been declared
  src/core/world-combat/WorldLangBaStanceHelper.ts:224:9
  Plugin: vite:oxc
```

File được `WorldCombatRuntime.ts:50` và `WorldCombatScriptedDefeatHelper.ts:10-11` import.
→ **Cả module combat runtime không load được**: dev server trắng, build fail, test chết.

### 1.2 `src/services/save/SaveCoordinator.ts:43` — IMPORT KHÔNG TỒN TẠI

```ts
import { V3_KERNEL_SLICE_VALIDATORS, validateXinfaV3Slice } from './slices/v3KernelSlices'
```

`v3KernelSlices.ts` chỉ export `V3_KERNEL_SLICE_VALIDATORS`. `validateXinfaV3Slice` **không tồn tại
ở bất kỳ đâu trong repo** (đã grep `src`, `legacy`, `tools`, `scripts`, `dist`, `_hkh_drive_readable`).

`SaveCoordinator` gọi nó ở dòng 172 với chữ ký `(rawVal, originBasicSkillId)`. Logic tương đương đã
có sẵn trong `SessionRestoreHelper.ts:331-344` (`normalizeLegacyXinfaRaw` + `xinfaPersistedStateSchema`).

Import named export không tồn tại là lỗi cứng trong ESM/Vite → **toàn bộ đường load save chết**.
`loadFromRepository` gọi `quarantineRawSave()` khi parse fail → nguy cơ đẩy save lành vào quarantine.

---

## 2. SAI LOGIC THẬT

### 2.1 `src/components/world/dispatchM2Action.ts:150` và `160` — chọn node kế tiếp sai thứ tự

Code mới:

```ts
const nextMeridian = MERIDIAN_IDS.find((id) => (body?.meridianRanks?.[id] ?? 0) < 4)
const nextOrgan = ORGAN_IDS.find((organId) => (organs[organId] ?? 0) < MAX_ORGAN_RANK)
```

Lấy node **đầu tiên chưa max**. Nhưng `getActiveSequentialMeridian` (`BodyMeridiansV3.ts:180-191`)
duyệt **theo tầng trước, id sau**: rank 1 cho tất cả 8 kinh mạch, rồi mới rank 2. Và
`checkSequentialMeridianPrereq:245` chặn nếu `requestedMeridianId !== active.meridianId`
→ trả `meridian_out_of_order`.

Ví dụ: `nham=1, doi=0`. Hàm sequential trả `doi` (rank 1). Dispatch trả `nham`
→ `upgrade_meridian` fail `meridian_out_of_order`. **Nút "đột phá" ở UI chết mỗi khi rank không
đều** — tức gần như luôn, vì tiến trình là tuần tự.

Y hệt nhánh organ: `ORGAN_IDS.find(id => organs[id] < 9)` vs `getActiveSequentialOrgan` (`:193-205`).
`tam=1, can=0` → dispatch gửi `tam`, active là `can` → `organ_out_of_order`.

Lỗi TS7053 ở dòng 160 (`organs` là `{}` khi `body` undefined) chỉ là triệu chứng của cùng dòng code sai.

Không có test nào cho `advance_body_chapter` (grep toàn bộ test: 0 kết quả).

### 2.2 `src/core/combat/SkillDamageFormulaPreview.ts:383-390` — đọc field không tồn tại → NaN

`evalSectGaugeBarragePrimary` đọc:

- `spec.maxDrops`
- `spec.perDropPowerRatio`
- `spec.sameTargetDecayFloor`
- `spec.sameTargetDecayBase`

Không field nào tồn tại trên `SkillSectGaugeBarrageSpec` (`src/core/contracts/combatVfx3d.ts:314-332`).
Schema thật có: `maxCount`, `sizeTiers[].powerRatio`, `overlapDamageCurve`.

Hậu quả runtime: `Math.max(1, undefined)` = `NaN` → `hitCount = NaN` → vòng lặp
`for (let i = 0; i < NaN; ...)` không chạy → `decaySum = 0`, `effectiveRatio = NaN`.
→ **bảng xem trước damage của `thieu_lam_ban_nhuoc_chuong` hiển thị 0 / NaN**.

Test `SkillDamageFormulaPreview.test.ts` vẫn pass (3/3) vì không cover skill này.

Hàm `evalSkyConstellationPrimary` ngay trên thì khớp schema thật.

### 2.3 `src/core/world-combat/WorldLangBaStanceHelper.ts:222-226` + `261-262` — VFX from/to trùng nhau

`fromX`/`fromY` được chụp **trước** khi dời player, nhưng VFX lại dùng `player.position.x/y`
**sau** khi dời → `fromX === toX`, cú sidestep thành dịch chuyển 0 px.

Đây là lý do lint báo `fromX`/`fromY` unused: tác giả định dùng mà quên.

---

## 3. NỢ KỸ THUẬT THUẦN

### 3.1 `src/core/world-combat/WorldCombatRuntime.ts:342` — telemetry thiếu `element`

Telemetry `skill_cast` thiếu `element` (bắt buộc theo `CombatTelemetryEvent`,
`src/core/contracts/combatEvents.ts:83-90`).

Đã kiểm tra consumer duy nhất của `skill_cast` (`SessionCoordinatorBootstrap.ts:130`,
`SessionCoordinatorHelpers.ts:383`) chỉ đọc `skillId` và `inCombat` — **không chỗ nào đọc `element`**.
→ Lỗi hợp đồng kiểu, không sai hành vi.

### 3.2 `src/services/save/slices/v3KernelSlices.ts:5` — import thừa

`normalizeBodyChaptersV3State` import mà không dùng. Warning, nhưng `lint` chạy `--max-warnings 0`
nên vẫn fail.

### 3.3 `src/core/world-combat/WorldLangBaStanceHelper.ts:222-223` — lint error

`fromX`, `fromY` gán mà không dùng (`@typescript-eslint/no-unused-vars`). Xem 2.3.

---

## 4. DANH SÁCH LỖI TYPE-CHECK (nguyên văn)

```
src/components/world/dispatchM2Action.ts(160,50): error TS7053
src/core/combat/SkillDamageFormulaPreview.ts(384,37): error TS2339 'maxDrops'
src/core/combat/SkillDamageFormulaPreview.ts(385,28): error TS2339 'perDropPowerRatio'
src/core/combat/SkillDamageFormulaPreview.ts(390,45): error TS2339 'sameTargetDecayFloor'
src/core/combat/SkillDamageFormulaPreview.ts(390,81): error TS2339 'sameTargetDecayBase'
src/core/world-combat/WorldCombatRuntime.ts(342,64): error TS2345
src/core/world-combat/WorldLangBaStanceHelper.ts(224,9): error TS2451 'safePt'
src/core/world-combat/WorldLangBaStanceHelper.ts(252,9): error TS2451 'safePt'
src/services/save/SaveCoordinator.ts(43,38): error TS2305 'validateXinfaV3Slice'
```

---

## 5. THAY ĐỔI LOGIC ĐÁNG CHÚ Ý TRONG DIFF

- `dispatchM2Action.ts`: `advanceBodyChapterStep` chuyển hẳn sang `dispatchKernelCommand`
  (`advance_chapter` / `upgrade_meridian`) thay cho các hàm coordinator cũ;
  `complete_training_game` trả cứng `{ ok: false, reason: 'legacy_m2_training_purged' }`.
- `SaveCoordinator.ts`: thêm nhánh validate riêng cho `xinfaV3` (167-176), đồng bộ
  `equipment.silver` ↔ `unitStatsV3.silverBalance` (184-190), ghi đè `spritePackId` khi restore (191-196).
- `WorldCombatRuntime.ts`: thêm `armTravelDepartureProtection` + `travelDepartureImmunitySec`
  chặn `isPlayerInCombat`; reset `effectiveMaxHpReductionFraction` khi respawn.
- `WorldLangBaStanceHelper.ts`: đổi thứ tự — dời vị trí player trước, refund MP sau, và `onDodged`
  chỉ chạy khi hết ICD (trước đây chạy mọi lần).
- `BodyMeridiansV3.ts`: `sumToiCotDeltas`, `sumSingleMeridianDeltas`, `sumSingleOrganDeltas`
  bị bỏ `export` (hiện không có ai import ngoài file).
- Phần lớn khối lượng nằm ở UI body: `BodyGalaxyCore.vue`, `BodyNguKhiFigure.vue`,
  `BodyMeridianFigure.vue`, `bodyPourChannel.ts`, `BodyPaperDetailsCard.vue` — viết lại renderer.

---

## 6. HƯỚNG SỬA KHI QUAY LẠI

1. `WorldLangBaStanceHelper.ts`: xoá khai báo `safePt` thứ hai (252) và dùng `fromX/fromY` cho VFX
   (261-262) — sửa luôn 1.1 và 2.3.
2. `SaveCoordinator.ts`: bỏ import `validateXinfaV3Slice`; thay nhánh `xinfaV3` bằng logic
   `normalizeLegacyXinfaRaw` + `xinfaPersistedStateSchema` (theo `SessionRestoreHelper.ts:331-344`)
   hoặc viết hàm đó trong `v3KernelSlices.ts` rồi export.
3. `dispatchM2Action.ts`: dùng `getActiveSequentialMeridian(body)` / `getActiveSequentialOrgan(body)`
   thay cho `MERIDIAN_IDS.find` / `ORGAN_IDS.find`; xử lý `body` undefined (trả `{ ok: false }`).
4. `SkillDamageFormulaPreview.ts`: viết lại `evalSectGaugeBarragePrimary` theo schema thật
   (`maxCount`, `sizeTiers[].powerRatio`, `overlapDamageCurve`) — hoặc bỏ nhánh này nếu chưa cần.
5. `WorldCombatRuntime.ts:342`: thêm `element: sk.element` (hoặc field tương ứng trên `sk`).
6. `v3KernelSlices.ts`: bỏ import `normalizeBodyChaptersV3State` nếu không dùng.
7. Sau khi sửa: chạy `npm run verify` và `npx vitest run src/core/world-combat/WorldCombatRuntime.test.ts`
   để xác nhận module combat load lại được.

---

## 7. PHỤ LỤC — 94 FILE ĐÃ SỬA (chưa commit)

```
src/components/equipment/equipmentUiHelpers.ts
src/components/equipment/merchantAppraisalHelpers.ts
src/components/progression/BodyCuuChuyenFigure.vue
src/components/progression/BodyGalaxyCore.vue
src/components/progression/BodyHonNguyenFigure.vue
src/components/progression/BodyMeridianFigure.vue
src/components/progression/BodyMeridiansPanel.test.ts
src/components/progression/BodyMeridiansPanel.vue
src/components/progression/BodyNguKhiFigure.vue
src/components/progression/BodyPaperDetailsCard.vue
src/components/progression/BodyRefinementFigure.vue
src/components/progression/bodyPaperFigureGeometry.ts
src/components/progression/bodyPourChannel.ts
src/components/progression/tamPhapViewModel.ts
src/components/progression/voHocViewModel.ts
src/components/world/dispatchM2Action.ts
src/components/world/useWorldViewportMount.ts
src/composables/useWorldTransitionDirector.ts
src/core/body/BodyMeridiansV3.ts
src/core/character/CharacterCreationSystem.ts
src/core/combat/EnemyStatsV3.ts
src/core/combat/SkillDamageFormulaPreview.ts
src/core/combat/WeaponCastValidator.ts
src/core/combat/WuxiaDamagePipeline.ts
src/core/combat/XinfaCombatEffectsV3.ts
src/core/combat/assembledCombatAdapter.ts
src/core/combat/wuxiaCombatBridge.ts
src/core/duong-thanh/DuongThanhModule.ts
src/core/duong-thanh/DuongThanhSystem.ts
src/core/economy/ResourcePoolsModule.ts
src/core/economy/ResourcePoolsV3.ts
src/core/equipment/V3SubAffixCatalog.ts
src/core/homestead/HomesteadSystem.ts
src/core/homestead/KyBanGomokuEngine.ts
src/core/homestead/SixArtsHomesteadModule.ts
src/core/idle/OfflineProgressSystem.ts
src/core/idle/SimulationTicker.ts
src/core/idle/TimeAuthority.ts
src/core/ky-ngo/KyNgoCatalogThaiHuyenChain.ts
src/core/ky-ngo/KyNgoContracts.ts
src/core/ky-ngo/KyNgoWave6gThaiHuyen.test.ts
src/core/ky-ngo/LocalKyNgoDirectorStub.ts
src/core/orchestration/SessionCoordinator.ts
src/core/orchestration/SessionCoordinatorBootstrap.ts
src/core/orchestration/SessionCoordinatorFeedbackHelper.ts
src/core/orchestration/SessionCoordinatorHelpers.ts
src/core/orchestration/SessionHomesteadActions.ts
src/core/orchestration/SessionLiveBuffAssembler.ts
src/core/orchestration/SessionM2Actions.ts
src/core/orchestration/SessionM3Actions.ts
src/core/orchestration/SessionRestHelper.ts
src/core/orchestration/SessionRestoreHelper.ts
src/core/profession/WuXingProfessionSystem.ts
src/core/stats/CompactRealmCaps.ts
src/core/stats/SelfCultivatedStats.ts
src/core/stats/UnitStatsModule.ts
src/core/world-combat/WorldCombatCastHelper.ts
src/core/world-combat/WorldCombatChannelHelper.ts
src/core/world-combat/WorldCombatConsumableHelper.ts
src/core/world-combat/WorldCombatEnemyAi.ts
src/core/world-combat/WorldCombatEnemyHooksHelper.ts
src/core/world-combat/WorldCombatHitResolver.ts
src/core/world-combat/WorldCombatPlayerOps.ts
src/core/world-combat/WorldCombatRuntime.ts
src/core/world-combat/WorldLangBaStanceHelper.ts
src/core/world-combat/WorldNavSteering.test.ts
src/core/world-combat/WorldNavSteering.ts
src/core/world-combat/WorldSkySwordBarrageHelper.ts
src/core/world-combat/WorldTimedStatusSystem.ts
src/core/world-combat/WorldXinfaPassiveHelper.ts
src/core/world-combat/spatial/WorldCollisionWorld.ts
src/core/world-combat/spatial/WorldPathDetour.ts
src/core/world/WorldClock.ts
src/core/world/WorldMovementSystem.ts
src/core/world/WorldTravelSystem.test.ts
src/core/world/WorldTravelSystem.ts
src/core/world/WorldZoneGraph.ts
src/core/xinfa/TalentGraph.ts
src/core/xinfa/XinfaDeck.ts
src/core/xinfa/XinfaModule.ts
src/data/equipment/blueprintsAndMineralsCatalog.ts
src/data/maps/daoHoaZoneManifest.ts
src/data/maps/roadHiemDiaZoneManifest.ts
src/data/world/safeZoneBounds.test.ts
src/data/xinfa/sharedPassivesV3.ts
src/data/xinfa/v3MartialSkillsCatalog.ts
src/game/ws3d/Ws3dWorldHost.ts
src/locales/en.json
src/locales/vi.json
src/services/firebase/FirebaseCloudSaveHelpers.ts
src/services/firebase/FirebaseCloudSaveService.ts
src/services/save/SaveCoordinator.ts
src/services/save/slices/v3KernelSlices.ts
tests/e2e/m2-progression-and-arena.spec.ts
```

### Untracked (5)

```
_export_for_drive.mjs
_hkh_drive_readable/
_tmp_pr2_inspect.mjs
src/components/progression/honNguyenRainRenderer.ts
src/components/progression/nguKhiSpiralRenderer.ts
```
