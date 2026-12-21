# KẾ HOẠCH SỬA LỖI REFACTOR V3.5-PR1 — 2026-12-21

**Trạng thái:** chưa sửa gì. Tài liệu phương án, lập sau báo cáo
`BAO_CAO_LOI_REFACTOR_V3_5_PR1_2026-12-21.md`.
**Repo:** `E:\HiepKhachHanh` · nhánh `master` · HEAD `843c99f`
**Working tree:** 94 file đã sửa (chưa commit), +3507 / −2600 dòng; 5 mục untracked.

---

## 0. BỨC TRANH THỰC TẾ — KHÔNG PHẢI 7 LỖI, MÀ 5 TẦNG

Đã chạy thật từng cổng kiểm tra để biết sau khi sửa 7 lỗi type-check còn gì chặn:

| Cổng | Kết quả hiện tại |
|---|---|
| `vue-tsc --build --force` | 9 dòng lỗi / 5 file |
| `vite build` | **fail** (parse error `safePt`) |
| `eslint . --max-warnings 0` | 2 error + 1 warning |
| `knip` | 2 unused export |
| `qa:check` (size/complexity) | **22 error** |
| `vitest run` | **111/267 file fail** (105 do `safePt`, 6 khác) |
| `depcruise` | pass (1057 modules, 8341 deps) |

Nói cách khác: sửa 7 lỗi type-check xong vẫn còn **~30 lỗi khác** đang chặn
`npm run verify`.

---

## TẦNG 1 — HAI LỖI CHẶN, SỬA TRƯỚC TIÊN (~5 phút)

### 1.1 `src/core/world-combat/WorldLangBaStanceHelper.ts:224` + `252`

Xoá khai báo `safePt` thứ hai ở dòng 252, dùng lại biến ở 224.

Sửa luôn phần VFX: `fromX/fromY` ở 261-262 phải dùng biến đã chụp ở 222-223,
không phải `player.position` (đã bị ghi đè ở 225-226).

Kết quả: hết parse error, hết 2 lint error, hết lỗi VFX from/to trùng nhau.

### 1.2 `src/services/save/SaveCoordinator.ts:43`

Bỏ `validateXinfaV3Slice` khỏi import. Hai cách:

- **Cách A (nhanh, ít rủi ro):** xoá nhánh `if (key === 'xinfaV3')` ở 167-176, để
  `xinfaV3` đi qua validator chung `V3_KERNEL_SLICE_VALIDATORS` như trước.
  Mất tính năng truyền `originBasicSkillId` vào `normalizeLegacyXinfaRaw` khi load save.
- **Cách B (đúng ý tác giả):** viết hàm `validateXinfaV3Slice` trong
  `v3KernelSlices.ts`, export nó, dùng
  `normalizeLegacyXinfaRaw(raw, XINFA_SCROLLS_BY_ID, originBasicSkillId)` +
  `xinfaPersistedStateSchema.safeParse`. Logic đã có sẵn ở
  `SessionRestoreHelper.ts:331-344`, chỉ cần bê sang.

**Chọn cách B.** Nhánh đó tồn tại vì lý do thật (save cũ có starter skill khác nhau
theo origin); xoá đi là mất một bugfix.

Sửa xong hai chỗ này, 105/111 test file tự xanh lại.

---

## TẦNG 2 — HAI LỖI LOGIC, PHẢI SỬA THEO HÀNH VI

### 2.1 `src/components/world/dispatchM2Action.ts:150` và `160`

Thay `MERIDIAN_IDS.find(...)` / `ORGAN_IDS.find(...)` bằng
`getActiveSequentialMeridian(body)` / `getActiveSequentialOrgan(body)`
(đã export ở `BodyMeridiansV3.ts:180, 193`).

Xử lý `body` undefined bằng cách trả `{ ok: false, reason: 'no_body_state' }` trước khi gọi.

Bỏ `mode: 'sub_node'` ở payload: grep toàn repo chỉ có đúng một chỗ này dùng,
handler `upgrade_meridian` không đọc `mode`.

Sửa xong thì TS7053 cũng hết.

### 2.2 `src/core/combat/SkillDamageFormulaPreview.ts:383-390`

Viết lại `evalSectGaugeBarragePrimary` theo schema thật:

- `hitCount = spec.maxCount` (không phải `maxDrops`)
- `perHitRatio` lấy từ `spec.sizeTiers[].powerRatio` (trung bình có trọng số,
  hoặc tier `large` cho lần cuối)
- decay lấy từ `spec.overlapDamageCurve` (không phải `sameTargetDecayBase/Floor`)

Nếu không muốn tự bịa công thức, cách an toàn hơn: bỏ nhánh `sectGaugeBarrageSpec`
khỏi `evaluateSingleStagePreview`, để nó rơi về `evalStandardPrimary` như trước.
Preview sẽ kém chính xác cho skill đó nhưng không hiển thị NaN.

**Nghiêng về viết lại đúng**, vì `WorldSectGaugeBarrageHelper.ts:169-173` đã có
công thức overlap thật để tham chiếu.

---

## TẦNG 3 — NỢ KIỂU, SỬA CƠ HỌC

- `WorldCombatRuntime.ts:342`: thêm `element: sk.element`. `CombatSkillDef` có field
  `element` (`combat.ts:347`), không consumer nào đọc nên đây là sửa cho đúng hợp đồng.
- `v3KernelSlices.ts:5`: bỏ import `normalizeBodyChaptersV3State` (hoặc dùng nó trong
  hàm mới ở Tầng 1, cách B).
- `knip`: `DEFAULT_BACKGROUND_RESUME_SETTLE_MIN_SEC`
  (`SessionCoordinatorBootstrap.ts:216`) và `XINFA_CHU_THIEN_WEIGHT_SUB`
  (`TalentGraph.ts:35`): cả hai đều được dùng nội bộ file nhưng export thừa.
  Bỏ chữ `export`.

---

## TẦNG 4 — CỔNG QA, 22 LỖI

Đã đo bản HEAD để phân biệt cái nào do refactor gây ra: **toàn bộ 22 lỗi đều mới**,
vì ở HEAD không file nào vượt 700 LOC hay complexity 25. Nguyên nhân là refactor
thêm code vào các file đã gần trần.

### 4.1 Tám file vượt 700 LOC (701–761)

| File | LOC hiện tại |
|---|---|
| `src/core/combat/assembledCombatAdapter.ts` | 701 |
| `src/core/world-combat/WorldCombatCastHelper.ts` | 702 |
| `src/core/world-combat/WorldCombatRuntime.ts` | 708 |
| `src/core/homestead/SixArtsHomesteadModule.ts` | 708 |
| `src/game/ws3d/Ws3dWorldHost.ts` | 709 |
| `src/core/world-combat/WorldCombatEnemyHooksHelper.ts` | 711 |
| `src/core/orchestration/SessionCoordinatorHelpers.ts` | 716 |
| `src/core/orchestration/SessionCoordinator.ts` | 721 |
| `src/core/orchestration/SessionHomesteadActions.ts` | 761 |

Cách xử lý: tách helper ra file riêng (đúng hướng refactor đang làm), hoặc thêm entry
vào `qa/size-allowlist.json` có ngày hết hạn. Allowlist hiện rỗng; dùng nó là hợp lệ
nhưng nên là biện pháp tạm, không phải đích đến.

### 4.2 Mười bốn hàm vượt complexity 25

Nặng nhất:

- `execSessionPerformSectAction` 50 (`SessionCoordinatorBootstrap.ts:344`)
- `findCheapestV3XinfaNodeCost` 48 (`SessionHomesteadActions.ts:207`)
- `drawColumnStream` 33 (`honNguyenRainRenderer.ts:396`)
- `buildV3EnemyResolvedStats` 33 (`EnemyStatsV3.ts:295`)
- `isZoneGroundPointBlocked` 33 (`WorldMovementSystem.ts:212`)
- `stepPlayerChannel` 30 (`WorldCombatChannelHelper.ts:114`)
- `applyEnemyHazardVitalsDamage` 28 (`WorldCombatEnemyHooksHelper.ts:230`)
- `handlePoolsCommand` 28 (`ResourcePoolsModule.ts:40`)
- `executeKeepaliveCheckpoint` 27 (`FirebaseCloudSaveService.ts:285`)
- `summarizeEquippedStatsV3` 26 (`equipmentUiHelpers.ts:381`)
- `resolveEnemyStrike` 26 (`WorldCombatHitResolver.ts:385`)
- `executeCheckpoint` 26 (`FirebaseCloudSaveService.ts:420`)
- `validateSaveSlicesBundle` 26 (`SaveCoordinator.ts:135`) — do nhánh `xinfaV3` mới thêm;
  sửa Tầng 1 xong có thể tự hết.

Cách xử lý: tách nhánh điều kiện thành hàm nhỏ.

---

## TẦNG 5 — SÁU TEST FAIL KHÔNG DO `safePt`

- **`tests/architecture/asciiComments.test.ts`**: `BodyPaperDetailsCard.vue:4` có comment
  chứa `WuxiaCard's` — dấu nháy đơn làm parser của test hiểu nhầm. Sửa comment thành
  `WuxiaCard` không có sở hữu cách.
- **`tests/architecture/presentationAuthorityBoundary.test.ts`**:
  `BodyNguKhiFigure.vue:127` dùng `performance.now()` ngoài `TimeAuthority`. Phải truyền
  thời gian từ ngoài vào, hoặc dùng composable thời gian của hệ thống.
- **`tests/architecture/ws3dRenderPerfInvariants.test.ts`**:
  `public/assets/ui/wuxia-ui/body/ngu-khi-lotus-mandala-v1.png` 691 KB > trần 512 KB.
  File này có từ 18/12, không nằm trong diff — nhưng test fail vì nó. Cần nén PNG xuống
  dưới 512 KB.
- **`src/core/world/WorldTravelSystem.test.ts:308`**: `BOAT_HARBOR_ZONE_IDS` mới thêm
  `sect_dao_hoa_dao` (`WorldTravelSystem.ts:15`), test vẫn expect 3 zone cũ.
  **Thay đổi hành vi có chủ đích hay quên cập nhật test?** Phải quyết định: nếu thêm bến
  đò cho Đào Hoa Đảo là đúng thì sửa test, nếu không thì revert dòng đó.
- **`src/core/world-combat/SliceACombatAndBossOverhaul.test.ts:388`**: 925 thay vì 920 —
  hazard damage giờ đi qua mitigation mới (`WorldCombatEnemyHooksHelper.ts:261-282`,
  thêm `drMult`/`neiDefMult`). 5 HP chênh là do làm tròn. Test cần cập nhật kỳ vọng,
  hoặc công thức cần soát lại xem có định giảm damage hazard không.
- **`tests/architecture/qaSystemIntegrity.test.ts`**: chạy `scripts/qa/run-all.mjs` và
  fail vì chính 22 lỗi QA ở Tầng 4.

Hai cái cuối (WorldTravel + SliceA) là **quyết định thiết kế**, không phải sửa cho hết đỏ.
Cần chốt trước khi sửa.

---

## THỨ TỰ ĐỀ XUẤT

1. Tầng 1 (2 chỗ): hết parse error, 105 test xanh lại, build chạy được.
2. Tầng 2 (2 chỗ): sửa logic thật.
3. Tầng 3 (3 chỗ): nợ kiểu, cơ học.
4. Chạy lại `npm run verify`, xem còn gì.
5. Tầng 4: tách file/hàm hoặc allowlist có thời hạn.
6. Tầng 5 — 3 cái rõ ràng sửa luôn, 2 cái chờ quyết định.

Ước lượng: bước 1-3 khoảng 30-45 phút. Bước 5 là phần nặng nhất (tách 8 file, 14 hàm):
nên làm thành một đợt riêng, không gộp vào đợt sửa lỗi.

---

## PHỤ LỤC A — GÓI PATCH ĐANG CHỜ SO SÁNH

**Đường dẫn:** `C:\Users\hnkm0\Downloads\hiep-khach-hanh-v34-audit-patch-pack`
**Mtime:** 2026-12-21 16:26 (thư mục), file bên trong 16:16.

### Nội dung

```
apply.py                                  15158 B
README_VI.md                               4943 B
verify.ps1 / verify.sh                       355 / 362 B
scripts/verify_local_integrity.py          4852 B
patches/05B_P5B_audio_manifest_i18n.patch.txt   19899 B
patches/06_P6_ui_ascii_and_regression.patch.txt 16041 B
patches/P5B_and_P6_combined.patch.txt           35941 B
patches/optional_rescue/rescue_P5A_R3A_ThaiHuyen_wuXing50_core.patch.txt 1363 B
patches/keep_dropin/01_P1..05A_P5A_from_keep.patch.txt  357-361 B (rỗng, chờ dán từ Keep)
```

### 17 file mà gói patch nhắm tới

```
src/components/dungeon/DungeonAndBestiaryNoCheat.test.ts
src/components/world/DungeonArenaHudPill.vue
src/components/world/homestead/khaiKhoangAudio.ts
src/components/world/ky-ngo/kyNgoSfxCatalog.ts
src/components/world/KyNgoAmbientToast.vue
src/components/world/KyNgoWave6gUi.test.ts
src/core/ky-ngo/KyNgoCatalogThaiHuyenChain.ts
src/core/ky-ngo/KyNgoContracts.ts
src/core/ky-ngo/KyNgoEngine.test.ts
src/core/ky-ngo/KyNgoWave6gThaiHuyen.test.ts
src/data/xinfa/v3MartialSkillsCatalog.ts
src/game/audio/WorldAmbientAudioController.test.ts
src/game/audio/WuxiaAudioBridge.test.ts
src/game/ws3d/ws3dTransientKyNgoActorHelper.ts
src/locales/en.json
src/locales/vi.json
tests/architecture/kyNgoManualExclusivity.test.ts
```

Tất cả 17 file đều tồn tại trong repo.

### Giao nhau với working tree đang bẩn (6 file)

```
src/core/ky-ngo/KyNgoCatalogThaiHuyenChain.ts
src/core/ky-ngo/KyNgoContracts.ts
src/core/ky-ngo/KyNgoWave6gThaiHuyen.test.ts
src/data/xinfa/v3MartialSkillsCatalog.ts
src/locales/en.json
src/locales/vi.json
```

**Cảnh báo:** 6 file này vừa có thay đổi chưa commit từ refactor v3.5-PR1, vừa bị gói
patch P5-B/P6 nhắm tới. Phải so sánh trước khi áp — áp mù có nguy cơ ghi đè hoặc
lệch ngữ cảnh. Chưa áp gì.

### Ghi chú về gói

- `keep_dropin/01..05A` là file rỗng (357 B), chờ dán ghi chú Google Keep từ phiên trước.
  Nghĩa là P1..P5-A chưa có nội dung trong gói này.
- `P5B_and_P6_combined.patch.txt` là bản gộp của `05B` + `06`.
- `rescue_P5A_R3A` chỉ chạm 2 file: `KyNgoContracts.ts` + `KyNgoCatalogThaiHuyenChain.ts`.
- README nói các đợt P5-B (8 cụm) và P6 (5 cụm) đã đối chiếu trực tiếp với Drive và
  đóng gói đầy đủ; P1..P5-A thì không.

---

## PHỤ LỤC B — FILE ĐÃ TẠO TRONG ĐỢT NÀY

- `docs/reports/BAO_CAO_LOI_REFACTOR_V3_5_PR1_2026-12-21.md` — báo cáo lỗi (13.5 KB)
- `docs/reports/KE_HOACH_SUA_LOI_REFACTOR_V3_5_PR1_2026-12-21.md` — tài liệu này
