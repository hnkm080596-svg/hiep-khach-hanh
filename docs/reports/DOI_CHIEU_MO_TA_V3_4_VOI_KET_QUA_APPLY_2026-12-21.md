# ĐỐI CHIẾU MÔ TẢ CHIẾN DỊCH v3.4 VỚI KẾT QUẢ APPLY THỰC TẾ — 2026-12-21

**Trạng thái:** đã áp gói v2, đã commit `c828a97`. Chưa sửa 23 test fail.
**Nguồn mô tả:** bản mô tả chiến dịch kiểm toán 313 khối / 122 tệp / 8 đợt P1→P6-B.
**Repo:** `E:\HiepKhachHanh` · `master` · HEAD `c828a97`

---

## 0. KẾT LUẬN

Mô tả khớp với nội dung gói patch. Đã áp xong: **type-check 0 lỗi, lint 0 lỗi**.
Nhưng còn **23 file test fail (29 test)** — và phần lớn là do patch **cố ý đổi hành vi**
trong khi test cũ vẫn giữ kỳ vọng cũ. Một nhóm là xung đột trực tiếp với commit `843c99f`.

| Mốc | Test fail |
|---|---|
| `843c99f` (trước patch) | 1 test (PNG 691 KB > 512 KB) |
| `c828a97` (sau patch) | **29 test / 23 file** |

---

## 1. XUNG ĐỘT LỚN NHẤT: P1 ĐẢO NGƯỢC COMMIT `843c99f`

Commit `843c99f` có tiêu đề *"spawn at Du Tien Dao Pavilion"* và đã sửa:
- `SessionCoordinatorBootstrap.ts`: `slices.world.position = { ...DU_TIEN_DAO_PAVILION_MEDITATION_POS }`
  (trước đó là `homeZone.safeSpawn`)
- `SessionRespawnAndTravel.test.ts`: thêm 3 assertion kỳ vọng spawn tại Du Tiên Đạo Pavilion,
  toạ độ (2295, 1623), `isResting === true`.

Patch P1 lại thêm `execEnsureValidRestoredSessionSpawn` — **giữ nguyên vùng và vị trí khi F5**,
chỉ lùi về đảo nhà nếu vùng không tồn tại. Đây chính là hành vi mà `843c99f` vừa bỏ.

Hệ quả: 4 test trong `SessionRespawnAndTravel.test.ts` fail, kỳ vọng `tieu_vien_gia_vien`
nhưng nhận `town_gia_hung` / `town_lac_duong`. Cùng nguyên nhân: `WorldM6Ui` (0 vs 45),
`SessionWorldActivityActions` (null), `KyNgoWave6fSatTran` (2 test).

**Đây là quyết định thiết kế, không phải lỗi kỹ thuật.** Phải chọn một trong hai:
giữ hành vi F5 của `843c99f` (spawn Du Tiên Đạo), hoặc theo P1 (giữ vị trí cũ).
Không thể cả hai.

---

## 2. CÁC NHÓM FAIL DO PATCH CỐ Ý ĐỔI HÀNH VI

| Nhóm | Test fail | Nguyên nhân |
|---|---|---|
| P2 — trọng số Tâm Pháp Phụ | `XinfaSystem.test.ts` (2) | Patch đổi `XINFA_CHU_THIEN_WEIGHT_SUB` từ 1/3 sang 0.35 cho tier >= 3. Test kỳ vọng 0.3333. |
| P2 — `sectExclusiveAffiliation` | `XinfaSystem.test.ts` (1) | Patch gắn trường phái cho võ học; test cũ khẳng định `tl_phuc_ma_dao` không được có. |
| P3 — giảm thương hazard | `SliceACombatAndBossOverhaul` (925 vs 920), `WorldXinfaIntegrationV34` (516 vs 510) | Patch thêm `drMult`/`neiDefMult` cho hazard. Test kỳ vọng số cũ. |
| P3 — Lăng Ba | `Wave2ABasicAndThanPhap` (2178.89 vs 2162), `ThieuLamViDaSkills` | Patch đổi cổng ICD hoàn MP, sàn 0.25s. |
| P5-A — Hộ Tiêu | `DuTienDaoActivityRuntime` (0.7 vs 0.7498), `HomesteadAndDropsV32`, `m2ProgressionAndCombatSoak` | Patch bỏ tiền cọc, đổi chi phí Hoạt Lực. |
| P6-B — vũ khí Ám Khí | `ws3dStationChoreography` (wp_dagger vs null) | Patch gắn `wp_dagger` cho `drill_weapon_amkhi`; test cũ kỳ vọng `null`. |
| P5-A — Bí Cảnh | `DungeonAndBestiaryNoCheat` (null) | Patch chuyển lượt quay Bí Kíp Tán Tu sang lúc mở rương. |

---

## 3. MỘT FAIL KIẾN TRÚC THẬT SỰ

**`tests/architecture/vitalsWriteAuthority.test.ts`** — fail vì `DungeonArenaRuntime.ts`
gán trực tiếp `built.entity.maxHp = scaledHp` và `built.entity.currentHp = scaledHp` (dòng 277-278),
thêm bởi P5-A để nhân máu Boss theo `partySize`.

Luật kiến trúc: chỉ `EntityVitalsSystem.ts` được ghi vào trường vitals. Patch vi phạm.
Cần chuyển sang API của `EntityVitalsSystem` thay vì gán trực tiếp.

---

## 4. CÁC FAIL CÒN LẠI

- `tests/architecture/asciiComments.test.ts` — comment `WuxiaCard's` trong `BodyPaperDetailsCard.vue:4`
  (có từ trước, không do patch).
- `tests/architecture/presentationAuthorityBoundary.test.ts` — `performance.now()` trong
  `BodyNguKhiFigure.vue:127` (có từ trước).
- `tests/architecture/ws3dRenderPerfInvariants.test.ts` — PNG 691 KB > 512 KB (có từ trước, fail duy nhất ở `843c99f`).
- `tests/architecture/qaSystemIntegrity.test.ts` — chạy `scripts/qa/run-all.mjs`, fail vì 22 lỗi complexity/LOC.
- `tests/simulation/m1CombatSoak.test.ts` — fail sau patch (hành vi combat đổi).
- `src/core/stats/PhuongAn2OrganicGrowth.test.ts` — `postnatal` vs `innate` (P2 đổi trần Dưỡng Thành).
- `src/core/orchestration/Wave1OverhaulAuditRegression.test.ts` — 62 vs 62.4 (P1 đổi làm tròn insight).
- `src/components/world/WorldM6Ui.test.ts` — 0 vs 45 (cùng nhóm spawn P1).

---

## 5. NHỮNG GÌ MÔ TẢ NÓI ĐÃ ĐÚNG

Đã kiểm chứng trong code sau khi áp:

| Mô tả | Kiểm chứng |
|---|---|
| P1 giữ vị trí F5 qua `execEnsureValidRestoredSessionSpawn` | Có, `SessionCoordinator.ts:43,160` |
| P2 nâng `maxWuXingExclusive` 10 → 50 | Có, `KyNgoContracts.ts:116` |
| P5-B `entryCount: 99` | Có, 4 chỗ trong `WorldAmbientAudioController.test.ts` |
| P6-B gắn `wp_dagger` cho clip Ám Khí | Có, `ws3dRig2dWardrobe.ts:65,67-69` |
| P6-B chuẩn hoá `flute_play` | Có trong `ws3dRig2dPlayback.ts` |
| P5-B `?v=__WS3D_ASSET_REV__` | Có trong `kyNgoSfxCatalog.ts` |

---

## 6. VIỆC CÒN LẠI

1. **Chốt xung đột spawn** (mục 1): giữ `843c99f` hay theo P1. Đây là gốc của ~8 test fail.
2. Sửa `DungeonArenaRuntime.ts` vi phạm `vitalsWriteAuthority` (mục 3).
3. Cập nhật kỳ vọng test cho các thay đổi hành vi có chủ đích (mục 2) — hoặc revert phần đó.
4. Ba fail có từ trước (asciiComments, presentationAuthorityBoundary, PNG 691 KB).
5. 22 lỗi complexity/LOC của `qa:check` — chưa xử lý.

---

## PHỤ LỤC — TRẠNG THÁI GIT

```
c828a97 feat(audit): apply v2 audit patch pack P1-P6B with 4 manual fixes
3289c2d wip: checkpoint before applying v2 audit patch pack (P1-P6B)
843c99f refactor(v3.5-pr1): lock Backend 1A local/firebase, archive Supabase to legacy, spawn at Du Tien Dao Pavilion

54 files changed, 640 insertions(+), 251 deletions(-)
type-check: 0 lỗi
eslint --max-warnings 0: 0 lỗi
vitest: 29 fail / 1341 pass (1370)
```
