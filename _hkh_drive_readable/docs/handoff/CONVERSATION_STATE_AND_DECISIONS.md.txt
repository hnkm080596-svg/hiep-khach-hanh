# Lịch Sử Phiên Làm Việc, Nguyên Tắc Bất Biến & Bảng Trạng Thái (`Hiệp Khách Hành`)

- **Ngày chốt hồ sơ:** 2026-11-25 (`22:45 ICT`)
- **Phiên gốc (Local Windows):** Conversation `1f8d1254-7ab6-4fae-9122-49e60cef4872`, Swarm `"WS 3D World & Co Long Rig Slice"` (`head = #740`)
- **Kiến trúc mục tiêu:** Wuxia 3D Cel-Anime Realtime Idle/Action RPG (`src/core/**` headless TypeScript + Three.js `src/game/ws3d/` world + nhân vật/VFX gốc Cổ Long + cảnh 3D Wandering Sword).

---

## 1. Các Nguyên Tắc Làm Việc User Đã Khóa Cứng (BẮT BUỘC TUÂN THỦ)

1. **Luôn chia việc song song tối đa (Parallel Agents/Swarm):**
   - Bất kỳ việc độc lập nào (đo rig/GLB, trích VFX, code core TS, code Three.js VFX, audit bộ võ tiếp theo) đều phải chia song song cho nhiều agent cùng chạy.
   - **Chỉ tuần tự hóa** duy nhất quyền truy cập thư mục `tools/wuxia-sprite-pipeline/work/unity-scratch` khi chạy Unity batchmode.
2. **Tham vấn 1:1 gốc Cổ Long TRƯỚC KHI code bất kỳ Tâm Pháp mới nào:**
   - Tuyệt đối KHÔNG tự chế ghép prefab Unity lỗi để preview; luôn dùng 100% `TimelineAsset` + VFX gốc Cổ Long, quay **góc rộng toàn cảnh không cắt viền** (`camPos [7.8, 5.2, -3.6] fov=46` / `[8.6, 5.6, -4.0] fov=48`, tỉ lệ `540:380`, GIF `< 850 KB`, `16 FPS`, `disposal=1`, đặt tên file mới tránh cache UI).
   - Khi chưa có yêu cầu sửa từ User thì giữ 1:1 hiệu ứng gốc; chỉ biến tấu khi User chủ động đặt đề bài (như Chiêu `E` Nhất Thiểm 4 nhịp hay Chiêu `R` Từ Bi + Lập Địa + Sen 5 Cánh).
3. **Quay thực tế tại Sân Tập `Mộc Nhân Bất Tử` (`{ x: 1932, y: 1380 }`) & Kiểm duyệt bằng mắt:**
   - Đẩy toàn bộ quái đi tuần ra xa để khung hình Dojo sạch 100%.
   - Luôn bỏ khung `f_0000.jpg` trước manual-RAF trong script đóng gói GIF để không bị giật 1 khung vị trí cũ.
   - **BẮT BUỘC** dùng `read_file` tự soi ảnh proof PNG & các frame đỉnh chiêu trước khi gửi cho User — nếu thấy lỗi thị giác phải sửa ngay trước khi báo cáo!
4. **Nhịp kiểm thử nhanh khi chỉnh sửa — Full Gate chỉ chạy sau `"chốt"`:**
   - Trong lúc chỉnh lặp: chỉ chạy targeted `vitest` (`~2–4s`) + `tsc --noEmit` + `eslint --max-warnings 0` + `npm run qa:check`.
   - Chỉ chạy trọn bộ **`npm run verify` (11/11) + `npm run test:e2e` (12/12)** **ĐÚNG 1 LẦN SAU KHI User nhắn `"chốt"`** cho Tâm Pháp đó.
5. **Tuân thủ tuyệt đối Hiến Pháp Dự Án (`AGENTS.md`):**
   - **Luật #1 (One Rule, One Owner):** `EntityVitalsSystem.ts` là chủ sở hữu DUY NHẤT ghi `maxHp`, `currentHp`, `unreducedMaxHp`, `effectiveMaxHpReductionFraction`, `alive`. Không bao giờ tạo nhánh ghi buff/debuff/vitals song song!
   - **Luật #2 (Unidirectional Flow):** `src/core/**` có `0` import Vue, Pinia, Phaser hay Three.js.
   - **Luật #3 (Clock / Gameplay / Presentation):** Mọi đồng hồ chiến đấu (kể cả OOC của Mộc Nhân) chạy theo `dtSeconds` (sim-clock), tuyệt đối không lệ thuộc wall-clock `Date.now()`.
   - **Luật #6 / Rule A13:** `0` nhánh `if (sectId === ...)` hay `if (skillId === ...)` trong `src/core/**` và `src/game/ws3d/**`; mọi cơ chế mới đi qua contract khai báo (`combat.ts`, `combatVfx3d.ts`, `worldRuntime.ts`).
   - **Luật #8 (Code & UI):** Comment ASCII tiếng Anh trong mọi file `.ts/.vue/.js/.mjs/.cjs`; `100%` text UI tiếng Việt trong `vi.json` đồng bộ `en.json`; file sản phẩm `< 400` warn / `< 700` fail LOC, cognitive complexity `<= 25`; mọi folder sản phẩm mới khai báo trong `qa/lens-map.json`.
   - **Ngân sách tài sản:** Entry bundle `index-*.js < 900 KB`; tổng VFX pack `public/assets/ws3d/vfx/` `< 7.8 MB` *(hiện `6.213 MB`)*; Hero base GLB `<= 3.0 MB`; shared anim pack `<= 1.2 MB`; weapon GLB `<= 500 KB`.
   - **Kho gốc Read-Only:** Tuyệt đối không sửa `E:\tutienidle`, `Wandering Sword`, `GuLong AssetBundles`, `QCBH`.
   - **Giao tiếp:** Trả lời ngắn gọn bằng tiếng Việt, luôn đính kèm link click `file:///` (dùng gạch chéo `/`). Không tự ý `git push`.

---

## 2. Bảng Trạng Thái Các Tuyệt Học Môn Phái

| Môn Phái | Bộ # | Tên Tâm Pháp & ID | Binh Khí & Hệ | Trạng Thái | Tệp Chính |
|---|---|---|---|---|---|
| **Thiếu Lâm** | #1 | **La Hán Bàn Nhược Công** (`shaolin_la_han_ban_nhuoc`) | Quyền (`fist`) · Thuần Kim | **100% CHỐT & VERIFIED** (`11/11 verify` + `12/12 e2e`) | `src/core/sect/modules/thieu_lam/laHanBanNhuocSkills.ts`, `src/game/ws3d/ws3dVfxShaolinPresets.ts`, `ThieuLamLaHanSkills.test.ts` |
| **Thiếu Lâm** | #2 | **Vi Đà Phục Ma Côn** (`shaolin_vi_da_phuc_ma`) | Côn (`spear_staff`) · Thuần Kim | **100% CHỐT & VERIFIED** (`11/11 verify` + `12/12 e2e`) | `src/core/sect/modules/thieu_lam/viDaPhucMaSkills.ts`, `src/game/ws3d/ws3dVfxShaolinStaff*.ts`, `hero_anim_thieu_lam_con.glb`, `ThieuLamViDaSkills.test.ts` |
| **Thiếu Lâm** | #3 | **Nhiên Mộc Từ Bi Đao** (`shaolin_nhien_moc_tu_bi`) | Đao (`saber`, `wp3001a`) · Kim + Hỏa | **CODE v8 XONG 100% (`#737/#739/#740`), CHỈ CÒN QUAY GIF v8 & CHỜ USER CHỐT** | `src/core/sect/modules/thieu_lam/nhienMocTuBiSkills.ts`, `src/game/ws3d/ws3dVfxShaolinSaber*.ts`, `ws3dGoldenCrescentMesh.ts`, `ws3dSpectralPhapTuong.ts`, `ws3dWeaponAura.ts`, `ws3dDebuffVisuals.ts`, `hero_anim_thieu_lam_dao.glb` (`768.1 KB`), `wp3001a_saber.glb` (`258.1 KB`), `ThieuLamNhienMocSkills.test.ts` |
| **Võ Đang** | #1 | **Thái Cực Vô Chiêu** (`wudang_thai_cuc_vo_chieu`) | Kiếm (`sword`, `wp2*a`) · Hành Thổ + Âm–Dương | **AUDIT 1:1 XONG 100% (`#725`), CHỜ USER CHỌN MÃ** | `docs/handoff/consult_04_vo_dang_thai_cuc_vo_chieu.md` + `vo_dang_thai_cuc_manifest.json` |
| **Võ Đang** | #2 | **Lưỡng Nghi Hóa Kình** (`wudang_luong_nghi_hoa_kinh`) | Quyền (`fist`) | Chưa audit (sẵn sàng chạy song song khi code Võ Đang #1) | Thiết kế tại `docs/design/wuxia-reboot/17c-sect-02-vo-dang.md` |
| **Võ Đang** | #3 | **Thái Ất Huyền Môn Kiếm** | Kiếm (`sword`) | Hàng đợi | `docs/design/wuxia-reboot/17c-sect-02-vo-dang.md` |
| **Cái Bang / Ngũ Độc / Đào Hoa Đảo** | — | Các môn phái tiếp theo | — | Hàng đợi | `docs/design/wuxia-reboot/17d..17f` |

---

## 3. Tóm Tắt Diễn Biến Phản Hồi Của User Trên **Thiếu Lâm #3 (`Nhiên Mộc Từ Bi Đao`)**

*(Giúp Cloud Agent nắm trọn "gu" hình ảnh & cảm giác đánh mà User đã tinh chỉnh qua từng vòng)*:

1. **Vũ khí & Thế thủ:** Đao `wp3001a` (*Cửu Hoàn Giới Đao*), thế thủ `0B` (`fight_single_idle04` — đứng thẳng trầm tĩnh, gọn ARPG).
2. **Ô `[1]` Auto (`1B` — `100 → 101 → 015`):**
   - User chê nhịp đều máy -> đổi sang nhịp võ hiệp bất đối xứng **"1-2 ... BÙM 3!"** (`0.46s → 0.36s → 0.85s`).
   - User yêu cầu đòn 3 về đúng tư thế chiến đấu -> đã blend mượt `f18..f27` về `combat_idle_saber` (`0B`, sai số `0.041°`, chân khóa `y = 0`).
   - User khen vệt bán nguyệt v7 nhưng góp ý chưa khớp đúng vị trí đao -> `#737` + `#739` đã đo 240-FPS và khóa cứng `endYawRad` + `localOffset` ôm sát lưỡi đao (hết xoay ra sau lưng!).
3. **Ô `[2]` Tuyệt Kỹ Thường (`W`):**
   - User loại hẳn bản cũ phóng cục cầu/vòng dọc + loại chuyện giật lùi + loại lỗi vung 2 nhát ra 1 đao khí.
   - Đích đến User chốt (đã code xong ở `#739/#740`): **1 nhát chém cận chiến duy nhất (`75%` sát thương, `L → R` draw-slash `skill_nm_nhat_thiem_reappear`)**, ngay đỉnh chém (`0.22s`) tách ra **1 lưỡi bán nguyệt vàng 3D nằm ngang (`25%` sát thương)** đồng hướng, đồng kích thước, bay thẳng xuyên mục tiêu.
4. **Ô `[3]` Khinh Công (`E` — *Từ Bi Nhất Thiểm*):**
   - Ý tưởng gốc của User: lập tức biến mất/tàn ảnh → tàn ảnh lướt chém riêng từng nhát `/` rồi `\` thành dấu `X` (KHÔNG trùng thời điểm biến mất!) → tàn ảnh tan, nhân vật hiện lên rõ thực hiện chém ngang cùng lúc nổ VFX.
   - Nâng cấp mới nhất (đã code xong ở `#739/#740`): **trả nhân vật về lại đúng vị trí cũ (`castOrigin`) khi hết kỹ năng** kèm chớp vàng `nm_nhat_thiem_return` (tự hủy nếu bị `[Q]` Parry ngắt giữa chừng).
5. **Ô `[4]` Ngộ Kỹ (`R` — *Lập Địa Thành Phật · Từ Bi Pháp Tướng*):**
   - **Loại bỏ hoàn toàn** tượng Phật đặc 3D (`buddha_phap_tuong_avatar.glb`) và cục tròn ở tay; User chọn **Pháp Tướng bóng mờ vàng `1.65×` phủ trực tiếp lên thân nhân vật (`ws3dSpectralPhapTuong.ts`)** + **hào quang lửa vàng bọc dọc trọn thân đao `0.94m` (`ws3dWeaponAura.ts`)**.
   - **Hoạt ảnh gầm `R`:** User xem `consult_04` Võ Đang và yêu cầu lấy hoạt ảnh **`2C` (`gl_skill_single_054` — giơ đao tụ khí rồi giang tay ngửa mặt gầm lên trời)** cho chiêu `R` của Đao Thiếu Lâm → đã đóng gói chuẩn ở `#733` (`50f @ 24fps`, đỉnh gầm `f24 = 1.00s`, trả mượt về `combat_idle_saber`).
   - **2 Buff chính trong `12s` (không thể bị kháng `unresistableEffects`):**
     - **Từ Bi:** Tăng sát thương cực mạnh (`1.85×`) nhưng **không thể giết mục tiêu** (khóa máu địch `>= 1 HP`).
     - **Lập Địa:** Hero **không thể bị giết** (khóa máu Hero `>= 1 HP` trước cả cận chiến & đạn địch).
   - **Biến hóa cả 3 chiêu còn lại khi bật `R`:**
     - **`[1]` → `Phách Tuyết Kim Đao`:** Đã tăng tốc đúng nhịp nhanh như chớp của `012` (`0.28 / 0.26 / 0.36s`, cycle CD `0.30s`, `repeatHitSpec 0.10s`, lưỡi bán nguyệt chữ X sắc nét `NormalBlending`).
     - **`[2]` → `Khai Thiên Xích Viêm Hoàng Kim`:** Ngoài nhát bổ trời + vết nứt dung nham, ngay đỉnh bổ (`1.58s`) phóng ra **5 luồng đao khí dọc hình nón (`52°`)** — mỗi luồng trúng cộng `+1` tầng `Kim Sát` (**"trúng càng nhiều add càng nhiều"**, `1..5` tầng!).
     - **`[3]` → `Kim Sát Thiền Liên` (`Bị Động` — huy hiệu vàng HUD):** Vòng **chữ Vạn `卍` vàng xoay tròn dưới chân Hero**; mỗi đòn đánh gắn **1 tầng `Kim Sát` (`-5%` Max HP/tầng tới khi out-combat)** hiển thị **Sen 5 Cánh Vàng (`1 → 4` cánh)**; khi chạm **đủ 5 cánh (`completed: true`)**, 5 cánh sen bùng sáng xoay nhanh, bay bổng & tan biến thành ánh vàng (`0.75s`), chuyển thành **ấn debuff `Kim Sát` trừ `-25%` Max HP** gọn đẹp ở chân địch tới khi rời chiến đấu!

---

## 4. Các Mảnh Ghép Phụ Đang Chờ (Không Khẩn Cấp)
- **Nhạc nền Google Flow Music:** Trên local có 1 browser subagent đang dừng chờ đăng nhập Google Flow; trên Cloud làm theo Bước 5 trong `infra/cloud/README.md` (`infra/cloud/audio/wuxia_soundtrack_prompts.json` + `process_flow_audio.py` / Colab `04_flow_audio_mastering.ipynb`).
- **Tối ưu nhỏ E2E `m7`:** Trong `tests/e2e/m5-vo-dang-quests-gacha-world.spec.ts` (hoặc `m7`), `walkToPoint(page, 1910, 1475, 42)` từng flake 1 lần vì `stopRadius = 42` khiến click portal phía nam chạm mép thanh skill; nếu gặp lại thì siết `stopRadius` xuống `24` giống `m3`.
