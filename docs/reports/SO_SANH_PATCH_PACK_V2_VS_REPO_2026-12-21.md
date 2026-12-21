# SO SÁNH GÓI PATCH v2 (P1→P6-B) VỚI CODE HIỆN TẠI — 2026-12-21

**Nguồn:** `C:\Users\hnkm0\Downloads\hiep-khach-hanh-v34-audit-patch-pack-v2\hiep-khach-hanh-v34-audit-patch-pack-v2`
(giải nén bị lồng thêm một cấp thư mục)
**Đích:** `E:\HiepKhachHanh` · `master` · HEAD `843c99f` · 94 file dirty (chưa commit)
**Phương pháp:** parse từng khối `FILE: / <<<<<<< SEARCH / ======= / >>>>>>> REPLACE`, so nguyên văn
với file hiện tại (chuẩn hoá CRLF + trailing space), tự map lại 10 đường dẫn cũ. Không áp gì.

---

## 0. KẾT LUẬN NGẮN

v2 sửa được phần lớn lỗi của v1: **conflict giảm từ 12 xuống 5**, và 4 trong 5 cái còn lại thực chất
đã áp rồi (chỉ khác dạng). Nhưng **v2 vẫn chưa sửa được một lỗi chặn** — khối `v3KernelSlices.ts`
vẫn lệch đúng một dấu cách như v1.

| Trạng thái | v1 | v2 |
|---|---|---|
| APPLIED | 175 | **179** |
| APPLICABLE | 115 | **127** |
| APPLICABLE_INDENT | 2 | 2 |
| CONFLICT | 12 | **5** |
| Tổng khối unique | 304 | **313** |
| File đích | 114 | **122** |

---

## 1. BẢNG THEO TỪNG ĐỢT (v2)

| Đợt | APPLIED | APPLICABLE | CONFLICT |
|---|---|---|---|
| `01_P1_from_keep` | 34 | 7 | 4 |
| `02_P2_from_keep` | 56 | 4 | 0 |
| `03_P3_from_keep` | 55 | 7 | 0 |
| `04_P4_from_keep` | 34 | 9 | 1 |
| `05A_P5A_from_keep` | 0 | 63 (+2 indent) | 0 |
| `05B_P5B_audio_manifest_i18n` | 0 | 19 | 0 |
| `06_P6_ui_ascii_and_regression` | 0 | 7 | 0 |
| `06B_P6B_rig2d_wardrobe_bust_weapons` | 0 | 11 | 0 |
| `optional_rescue/rescue_P5A_R3A` | 2 | 0 | 0 |
| `P5B_P6_P6B_combined` | 0 | 37 | 0 |

Ghi chú: `P5B_P6_P6B_combined` là bản gộp của 05B + 06 + 06B (37 khối = 19 + 7 + 11), không tính
vào tổng unique.

---

## 2. NĂM XUNG ĐỘT CÒN LẠI — PHÂN LOẠI

### 2.1 Đã áp rồi, chỉ khác dạng viết (3 khối)

| File | Tình trạng thật |
|---|---|
| `src/services/save/SaveCoordinator.ts` | 5 dòng import trong REPLACE đã có đủ ở dòng 36-43, nhưng viết dạng multi-line khác. Ngữ nghĩa giống hệt. |
| `src/core/orchestration/SessionCoordinatorBootstrap.ts` | Gate `skipStrictValidation` + `DEFAULT_BACKGROUND_RESUME_SETTLE_MIN_SEC` + `execResumeSessionFromBackground` đã có (dòng 204-234). |
| `src/core/orchestration/SessionCoordinator.ts` | `execResumeSessionFromBackground` đã import ở dòng 43. |

→ Không cần làm gì. Ba khối này chỉ báo conflict vì văn bản patch viết theo bản cũ.

### 2.2 Lỗi văn bản patch — lệch escape (1 khối)

**`src/core/world/WorldTravelSystem.test.ts`** (P4): patch viết `` `\\${harborId} harbor anchor` ``,
repo viết `` `${harborId} harbor anchor` ``. Lệch một dấu `\`.

Đây là khối cập nhật test cho `BOAT_HARBOR_ZONE_IDS` 3→4 zone (thêm `DAO_HOA_ZONE_ID`), đổi
`anchor` sang `resolveZoneBoatDockPoint(harborZone)`, và `toHaveLength(3)` → `toHaveLength(4)`.
**Chưa áp** → test `WorldTravelSystem.test.ts:308` vẫn fail như báo cáo trước.

### 2.3 Lỗi văn bản patch — lệch một dấu cách (1 khối) — ĐÂY LÀ LỖI CHẶN

**`src/services/save/slices/v3KernelSlices.ts`** (P1):

```
patch: `xinfaV3.${i.path.join('.')}:${i.message}`
repo : `xinfaV3.${i.path.join('.')}: ${i.message}`
```

Khối này định nghĩa `validateXinfaV3Slice` — đúng hàm đang thiếu gây TS2305 ở
`SaveCoordinator.ts:43`. **v2 vẫn chưa sửa dấu cách này**, nên áp v2 xong lỗi chặn vẫn còn.

---

## 3. HAI LỖI CHẶN: v2 SỬA ĐƯỢC MỘT, CÒN MỘT

| Lỗi | v1 | v2 |
|---|---|---|
| `WorldLangBaStanceHelper.ts` `safePt` khai báo 2 lần (parse error) | 3 khối CONFLICT (văn bản hỏng `\vert{}`) | **ĐÃ SỬA**: 2 khối sạch, 1 APPLIED + 1 APPLICABLE. Áp khối 2 là hết parse error. |
| `SaveCoordinator.ts` import `validateXinfaV3Slice` không tồn tại (TS2305) | CONFLICT (lệch 1 dấu cách) | **VẪN CÒN**: CONFLICT (lệch 1 dấu cách) |

Khối langba trong v2 (APPLICABLE):

```
SEARCH:   const stepSeq = input.nextEventSeq()
          const safePt: WorldPoint = solve.safePoint
          input.pushVfxEvent({ ... x: safePt.x, y: safePt.y, fromX: player.position.x, fromY: player.position.y,
REPLACE:  const stepSeq = input.nextEventSeq()
          input.pushVfxEvent({ ... x: safePt.x, y: safePt.y, fromX, fromY,
```

Áp khối này xong: hết parse error `safePt`, hết 2 lint error `fromX/fromY` unused, và hết lỗi
VFX from/to trùng nhau (dùng biến đã chụp trước khi dời).

---

## 4. BA LỖI LOGIC VẪN CÒN TRONG v2

Kiểm tra chuỗi trong toàn bộ REPLACE của v2: **không có khối nào sửa ba lỗi này**.

| Lỗi | Khối trong v2 | Trạng thái |
|---|---|---|
| `dispatchM2Action.ts` dùng `MERIDIAN_IDS.find` / `ORGAN_IDS.find` → sai thứ tự tuần tự | P2 | APPLIED nguyên văn |
| `SkillDamageFormulaPreview.ts` đọc `maxDrops`, `perDropPowerRatio`, `sameTargetDecay*` (không tồn tại) | P3 | APPLIED nguyên văn |
| `WorldCombatRuntime.ts:342` telemetry `skill_cast` thiếu `element` | P3 | APPLIED nguyên văn |

Đã grep các chuỗi sửa đúng (`getActiveSequentialMeridian`, `getActiveSequentialOrgan`,
`spec.maxCount`, `overlapDamageCurve`, `element: sk.element`): **0 kết quả** trong v2.

---

## 5. v2 ĐÃ THAY ĐỔI GÌ SO VỚI v1

9 khối chỉ có ở v1, 18 khối chỉ có ở v2.

**v2 sửa:**
- `WorldLangBaStanceHelper.ts`: 3 khối hỏng → 2 khối sạch (đúng như README nói).
- `WorldCombatChannelHelper.ts`: thêm 2 khối (ticksPerCastCycle / landedAny) vào P3.
- `TimeAuthority.ts`: 2 khối mới (cache calendar minute bucket) — APPLIED.
- `FirebaseCloudSaveService.ts`: 1 khối mới (casQuarantinedEpochByUserId) — APPLICABLE.
- `useWorldTransitionDirector.ts`: khối requestBoatTravel viết lại — APPLICABLE.
- `KyNgoWave6gThaiHuyen.test.ts`: khối `forbiddenNumbers` thêm `< ?50|<= ?49` — APPLICABLE.
- `06_P6_ui_ascii_and_regression`: gọn lại còn 7 khối (v1: 8), bỏ 2 khối đã áp.

**v2 bỏ:**
- `WorldCombatRuntime.ts`: 1 khối `tryAvoidIncomingThreat` (v1 có, v2 không).
- 2 khối `KyNgoWave6gThaiHuyen.test.ts` (bản v1 có marker `(R3-A)`, v2 bỏ).

**v2 thêm mới:**
- `06B_P6B_rig2d_wardrobe_bust_weapons.patch.txt` — 11 khối trên 7 file, tất cả APPLICABLE:
  `ws3dActorLayer.ts`, `ws3dHeroSheetResolver.ts` (2), `ws3dModularWardrobe.ts`,
  `ws3dRig2d.test.ts` (2), `ws3dRig2dLoader.ts` (2), `ws3dRig2dPlayback.ts` (2),
  `ws3dRig2dWardrobe.ts`.
- `P5B_P6_P6B_combined.patch.txt` — bản gộp 37 khối.

---

## 6. ĐƯỜNG DẪN CŨ — v2 VẪN DÙNG, NHƯNG apply.py TỰ XỬ LÝ ĐƯỢC

29 khối vẫn trỏ `src/components/world/...` cũ (10 file đã dời sang `progression/`, `profession/`,
`dungeon/`, `jianghu/`, `equipment/`).

Kiểm tra `apply.py` v2: có `resolve_target_file()` — nếu không tìm thấy đường dẫn trực tiếp thì
tìm theo basename, và nếu duy nhất một file trùng tên thì tự resolve. Đã đối chiếu: cả 10 basename
đều chỉ khớp 1 file trong repo. **Nên apply.py v2 sẽ tự xử lý, không cần sửa patch.**

---

## 7. CÒN PHẢI ÁP — 127 KHỐI KHẢ DỤNG

| Nhóm | Số khối | Ghi chú |
|---|---|---|
| P1 còn thiếu | 7 | `SimulationTicker`, `SessionRestHelper`, `SaveCoordinator`, `FirebaseCloudSaveService`, `useWorldViewportMount`, `SessionRestoreHelper`, `SessionCoordinatorBootstrap` |
| P2 còn thiếu | 4 | `SixArtsHomesteadModule`, `CompactRealmCaps`, `XinfaDeck`, `SessionCoordinatorHelpers` |
| P3 còn thiếu | 7 | `wuxiaCombatBridge`, `SessionCoordinatorBootstrap` (2), `WorldCombatRuntime` (2), `WorldSkySwordBarrageHelper`, `WorldTimedStatusSystem` |
| P4 còn thiếu | 9 | `LocalKyNgoDirectorStub`, `WorldCombatEnemyAi` (4), `WorldCombatPlayerOps` (2), `Ws3dWorldHost`, `useWorldTransitionDirector` |
| P5-A | 63 (+2 indent) | Kho Trữ Vật, Chợ Ký Gửi, Hộ Tiêu, Minh Ký, Bí Cảnh, Kỳ Ngộ |
| P5-B | 19 | audio manifest, BASE_URL, SFX Tiêu, vi/en i18n |
| P6 | 7 | ASCII UI/3D, test biên R3-A, guard kiến trúc 19/19 bước |
| P6-B | 11 | Rig2D, bust 8/18 bộ y phục, packId colong_*, wp_dagger/wp_flute |
| **Tổng** | **127** | |

---

## 8. THỨ TỰ ĐỀ XUẤT

1. Sửa 1 dấu cách trong khối P1 `v3KernelSlices.ts` (`:${i.message}` → `: ${i.message}`) → áp → hết TS2305.
2. Sửa 1 dấu `\` trong khối P4 `WorldTravelSystem.test.ts` (`\\${harborId}` → `${harborId}`) → áp → test xanh.
3. Chạy `apply.py --dry-run` để xác nhận 3 khối "đã áp khác dạng" được bỏ qua an toàn.
4. Sửa 3 lỗi logic (mục 4) trong patch trước khi áp phần còn lại.
5. Áp toàn bộ 127 khối còn lại.
6. Chạy lại `npm run verify`.

---

## PHỤ LỤC — SỐ LIỆU THÔ

```
PATCH FILES: 10   RAW BLOCKS: 352   UNIQUE BLOCKS: 313
UNIQUE STATUS: APPLICABLE 127 | APPLIED 179 | CONFLICT 5 | APPLICABLE_INDENT 2
UNIQUE TARGET FILES: 122   REMAPPED BLOCKS: 29
```
