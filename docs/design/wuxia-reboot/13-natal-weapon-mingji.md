# Chương #13 — Đúc Thần Binh 4 Giai Đoạn × Minh Ký & Mệnh Văn 2.5D

- **Trạng thái:** ✅ Đã chốt — `v2.2 — Code-Aligned` (`2026-11-21` — đồng bộ 5 phẩm `ArtifactGrade`, sửa telemetry 2.5D rỗng & gỡ `gemSealProcsById`)
- **Baseline đối chiếu:** `master` commit `08e321d61` (`CURRENT_SAVE_VERSION = 99 → v100+`)
- **Code gốc kiểm chứng trực tiếp trên `master`:** `src/core/artifact/{Artifact,ArtifactDomain,ArtifactLifecycleStage,ArtifactProgression}.ts`, `src/core/world-combat/{WorldArtifactCombatController,WorldCombatSettlement}.ts`, `src/data/artifact/{Artifacts,ArtifactSpiritDialogue,ThaiHuKiemPhoi,NguHanhChau,TranNhacHuyenDinh,HonNguyenLinhAn}.ts`, `src/core/mingji/{MingJiTypes,MingJiTelemetryCollector,MingJiInscriptionResolver,MingJiBattleTracker,MingJiSaveValidation}.ts`, `src/data/mingji/MingJiInscriptions.ts`

---

## 1. Đúc Kiếm / Vũ Khí Bản Mệnh 4 Giai Đoạn (Chốt `1.B` — Đi Theo & Linh Tính Vũ Khí)

Chuyển đổi *Bản Mệnh Pháp Bảo* Tu Tiên trên `master` thành **Đúc Kiếm / Vũ Khí Bản Mệnh 4 Giai Đoạn** đậm chất Cao Võ:

1. **Giai đoạn 1 (*Hậu Thiên* — thay `mortal_jade`):** Phôi Nguyên Sơ / Cổ Ngọc (mở Dòng 1).
2. **Giai đoạn 2 (*Tiên Thiên* — thay `qi_refining_jade`):** Phôi Vũ Khí Khai Quang (mở Dòng 1–2 + xem trước `25%` Mệnh Văn).
3. **Giai đoạn 3 (*Tông Sư* — thay `foundation_embryo`):** Thần Binh Khai Phong Hộ Chủ (mở Dòng 1–3 + **cứu tử `3.0s` `Lethal Guard`** + Thần Binh hiện diện **đi theo nhân vật trên bản đồ 2.5D**).
4. **Giai đoạn 4 (*Đại Tông Sư* — thay `golden_core_artifact`):** Thần Binh Tuyệt Thế (mở Dòng 1–4 + tăng cấp `Lv 1..12` × **5 Phẩm `pham..tien`** + hiệu ứng trợ chiến mỗi **`3.0s`** dưới dạng **Kiếm Khí / Khí Ý Hộ Chủ tự phát**).

- **Bỏ Khí Linh nói chuyện — Thay bằng Linh Tính của Kiếm / Vũ Khí:** Gỡ bỏ `ArtifactSpiritDialogue.ts`; Thần Binh hộ chủ phản ứng qua kiếm minh, quang ảnh, dao động khí ý khi giao tranh và đi theo nhân vật vĩnh viễn *(đã bỏ cơ chế xóa đồ Trọng Tu ở Chương #7)*.

---

## 2. Tự Do Chọn Loại Vũ Khí & 3 Trục Lỗi Cần Sửa Trong `Artifact*.ts`

1. **Sửa lỗi nguồn EXP bằng `0` (`ArtifactProgression.ts:85-97::getArtifactExperienceReward`):**
   - Hiện hàm này lấy EXP từ `enemy.rewards.techniqueMastery * 0.25`, mà `techniqueMastery` trên `master` đã bị đặt `0` trong `WorldDropTables.ts`! Sang v2, gắn nguồn EXP rèn Thần Binh trực tiếp vào **Kinh Nghiệm Võ Học / điểm tôi luyện thực chiến 2.5D**.
2. **Tháo khóa hủy Thần Binh khi đổi Tâm Pháp (`ArtifactProgression.ts:173-185::normalizeArtifactProgress` & `ArtifactLifecycleStage.ts:168-247`):**
   - Hiện `normalizeArtifactProgress` **hủy luôn `player.artifact`** nếu `artifactId !== resolveExpectedArtifactId(player)`, còn `buildLine2ModifiersForSystem` đang hardcode cho 4 hệ cũ `'spell' | 'sword' | 'body' | 'thai_huyen'` (cả `domain: 'spell'`).
   - Phải gỡ bỏ cả hai để người chơi **tự do chọn loại Vũ Khí Bản Mệnh** (*Kiếm, Đao, Quyền Sáo, Ấn…*) độc lập với Tâm Pháp Chiến Đấu & Môn Phái (Chương #8 & #17).
3. **Đồng bộ `ArtifactDomain.ts:15` & tinh gọn **5 Phẩm (`ArtifactGrade`)**:**
   - Code thật trên `master` dùng **`5` phẩm (`pham | linh | dia | thien | tien`, hệ số `1.0 → 1.60`)** với **3 trục nâng cấp** riêng (`realmLevel 1..12`, `grade` qua `doan_bao_thach` 10/25/60/150, `selectedPath: 'attack' | 'defense' | 'control'`). Cần thống nhất mốc mở khóa (`ArtifactProgression.ts:102` vs `ArtifactDomain.ts:15`) và gộp bớt loại đá đột phá thừa cho khớp với đầu ra Nghề **Thiết Tượng (Kim)** ở Chương #14.

---

## 3. Giữ Minh Ký ("Nhất Sinh Nhất Tự"), Sửa Telemetry 2.5D Rỗng & Dọn 13 Chữ Mệnh Văn

### 3.1. Sửa lỗi `WorldCombatSettlement.ts:313-339` đang truyền 0 vào Minh Ký!
- **Phát hiện nghiêm trọng khi audit `master`:** Khi kết toán chiến đấu 2.5D, `WorldCombatSettlement.ts:313-339` gọi `recordTurnBattleOutcome(...)` với toàn **bản đồ rỗng / số `0` cứng** cho `damageByMechanic`, `damageByElement`, `reactionsById`, `wardAbsorbed`, `manaShieldAbsorbed`, `directHpLost`, `effectiveHeal`, `overheal`, `resourcesGained`, `resourcesSpent` *(cùng trường cũ `gemSealProcsById` — bỏ khỏi Minh Ký vì đã gỡ `GemCombatRuntime` ở Chương #12)* — khiến hầu hết các chữ Mệnh Văn không thể ghi nhận đúng hành vi chiến đấu 2.5D!
- **Yêu cầu v2:** Thu thập đầy đủ telemetry từ `WorldCombatRuntime.ts` (sát thương theo cơ chế, phản ứng Ngũ Hành, Hộ Thể/Nội Lực hấp thụ, hồi phục, kích hoạt hiệu ứng Bộ) để kết tinh Mệnh Văn chính xác.

### 3.2. Làm sạch toàn bộ bảng 13 chữ `MingJiInscriptions.ts:9-23`
Bảng gốc có **13 chữ** (`chien, kiem, phap, the, dan, khi, tran, phu, thao, lam, khoang, tam, tinh`), không chỉ có `phu / tran / phap` cần sửa:
- **Gỡ bỏ:** `phu` (*Phù*), `tran` (*Trận*), `phap` (*Pháp Tu*).
- **Chuyển ngữ & gắn lại với 5 Nghề Ngũ Hành + Phong Cách Cao Võ (`tách khỏi associatedPath cũ`):**
  - `khi` + `khoang` → **Thiết Tượng (Kim)** *(Rèn & Khai khoáng)*.
  - `thao` + `lam` → **Lâm Nông (Mộc)** & **Y Sư (Thủy)** *(tách rõ dược thảo cho Thủy vs lâm mộc cho Mộc)*.
  - `dan` → **Y Sư (Thủy)** *(hoặc mở rộng thêm chữ cho **Trù Sư Hỏa** & **Tiêu Sư Thổ / Cướp Tiêu / Môn Phái** để mọi nghề đều có Mệnh Văn xứng đáng)*.
  - `chien`, `kiem`, `the`, `tam`, `tinh` → Chuyển `associatedPath: 'sword' | 'body'` sang **tag phong cách chiến đấu 2.5D & kỳ ngộ Môn Phái** tổng quát.
