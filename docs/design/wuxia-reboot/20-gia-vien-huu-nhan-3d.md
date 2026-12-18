# Chương #20 — Vân Tê Đảo (`6` Ô Cố Định · `0` Cấp Đảo), `6` Lục Nghệ & Minigame `Cầm Đài / Kỳ Bàn` (`v3.3`)

- **Phiên bản:** **`v3.3 — Playable World & Combat (Wave 37)`** (`2026-12-05`)
- **Tham chiếu code:** `src/core/homestead/{HomesteadSystem,DuTienDaoIslandCatalog,SixArtsHomesteadModule,CamDaiRhythmEngine,KyBanGomokuEngine}.ts`, `src/components/world/IslandStationModal.vue`, `src/components/world/homestead/{CamDaiMinigameModal,CamDaiGuqinStage,KyBanCaroModal}.vue`, `src/data/professions/{realHerbsCatalog,alchemyPoisonRecipes,wineFishSilkCatalog}.ts`
- **Liên chương:** [01 — Ba Quỹ & Save Schema v3](./01-core-loop-time-save.md), [05 — `16` Tâm Pháp DAG](./05-cultivation-realms-heart-methods.md), [13 — `13` Minh Ký Telemetry](./13-natal-weapon-mingji.md), [14 — `6` Lục Nghệ & `Hộ Tiêu PvE` 3D](./14-professions-production-market.md), [14A — `16` Thảo Dược Thật](./14a-herbs-planting-alchemy-poison.md), [19 — Dưỡng Thành Quỹ Tinh Lực](./19-duong-thanh-tale-of-wuxia.md).

---

## 1. Vân Tê Đảo 3D (`tieu_vien_gia_vien`) — `6` Ô Trồng Cố Định & `0` Cấp Đảo (`v3.3`)

1. **Quê Nhà Khởi Đầu (`1.B`):** Nhân vật tạo xong với bộ khởi đầu `starterKit` của `1/6` Xuất Thân xuất hiện ngay tại **Vân Tê Đảo** (kèm nghi thức đáp cột sáng `playHeroArrivalReform('home')`), tự do rèn Dưỡng Thành (`Tinh Lực`), làm `6` Lục Nghệ (`Hoạt Lực`) hoặc lên **Bến Thuyền** đi qua đúng **`4` Bến Thuyền** (`tieu_vien_gia_vien`, `town_gia_hung`, `sect_dao_hoa_dao`, `sect_cai_bang`) bằng màn che `cloud-blossom` (`peachBlossomStorm.ts` + mây/hạc) & Ấn Khởi Hành `650ms` — hoặc trở về đảo trực tiếp từ thanh Chiến Bại (`⛵ Về Vân Tê Đảo`) qua màn che đốt tro `burn` (`burnAwayCurtain.ts`) + Cột Sáng Đáp `1650ms`.
2. **Xóa Bỏ Cấp Đảo `Lv 1..12` & Cuộn Ẩn Sĩ Ma (`v3.2/v3.3`):**
   - Toàn bộ **`17` trạm hoạt động (`DU_TIEN_DAO_ACTIVITY_SPOTS`)** mở sẵn từ đầu (`homesteadLevel = 1`, `upgradeHomesteadLevel` trả `island_has_no_level`).
   - Có đúng **`6` ô trồng cố định (`plot_1..plot_6`)**; xóa sạch **`an_si_*` / `HERMIT_SCROLL_SIX_ARTS_MILESTONES`** ma (các bí kíp Tán Tu giờ là `5` quyển `giang_ho_*` chuẩn trong `XINFA_SCROLL_CATALOG_V3`!).
3. **Luật Trừ `Hoạt Lực (240)` & Quy Tắc EXP Nghề Thật:**
   - **Vườn Dược (`6` ô cố định):** Gieo hạt `0` phí, trừ `Hoạt Lực` lúc thu hoạch **`16` thảo dược thật (`16/16` icon) + `4` nông sản** (`0` EXP nghề khi thu hoạch) → dùng chế tại **`Lò Đan` (`18` công thức `y_thuat`)**, **`Độc Thất` (`6` công thức `doc_thuat`)**, và **`Tửu Phường` (`6` Danh Tửu `tuu_nghe`: `60s` CD, `0` flat insight, `+8%..32%` Chu Thiên `30m`, Thiếu Lâm Xuất Gia cấm uống)**.
   - **Câu Cá (`5` loài `isMeat: true`) & Nuôi Tằm (`2` nguyên liệu Tơ/Lụa):** `0` EXP nghề trực tiếp, tỉ lệ hiếm chỉ phụ thuộc `Phúc Duyên (0..100)`; Thiếu Lâm Xuất Gia cấm ăn cá (`sect_precept_blocks_meat`), vẫn bán lấy Bạc bình thường. Tơ/Lụa cấp trực tiếp cho **Rèn Công Tượng** (`RealForgingSystem.ts`).
   - **`IslandStationModal.vue`:** Đọc trực tiếp `layer0BaseStats` & `layer0WeaponMasteries` thật từ Save.

---

## 2. Hai Minigame Đình Cầm Kỳ (`Cầm Đài · Nhã Vận Cổ Cầm` 6 Làn & `Kỳ Bàn` 15×15 Caro) (`v3.3`)

Cả 2 trạm đều giữ **hồi chiêu bền vững `8 giờ`**, tiêu **`15 Hoạt Lực`**, và bảo đảm **sàn thưởng nền `60` EXP / `14` Tâm Trạng** (người chơi bận hoặc bỏ qua/thua vẫn không bao giờ lỗ), đồng thời thưởng thêm xứng đáng khi chơi tốt — mọi giá trị truyền từ UI đều được kẹp cứng (`clamp`) trong `SixArtsHomesteadModule.ts` (`moodRecovery ∈ [14, 24]`, `expGain ∈ [60, 90]`, `wuXingRoll01 ∈ [0, 1]`):

| Trạm Đình Cầm Kỳ | Engine Core & Modal UI (`0` Xianxia Deps) | Cơ Chế Chơi (`v3.3`) | Thưởng & Tỉ Lệ Scale |
|---|---|---|---|
| **`Cầm Đài`** (`art_cam_nghe`) | `src/core/homestead/CamDaiRhythmEngine.ts` + `CamDaiMinigameModal.vue` + `CamDaiGuqinStage.vue` | **Minigame `Nhã Vận Cổ Cầm` 6 làn phong cách gỗ Hồng Mộc chuẩn WWM (Wave 37):** Khung vàng chạm nổi `character-card-nine-slice-v2` trên mặt đàn gỗ Hồng Mộc (`#16100c → #211711 → #130d0a`), cầu đàn `Nhạc Sơn`, `5` chấm khảm xà cừ `Huy Vị`, `6` làn chia 2 tay — tay trái **`S · D · F`** (*Cung · Thương · Giốc*, dây vàng hoàng gia) \| tay phải **`J · K · L`** (*Chủy · Vũ · Biến Cung*, dây ngọc bích), ổ chạm tròn ruyi `50×50` `dao-luan-node@2x` không chồng chữ, hạt ngọc nốt đàn `34×34` vàng-ngọc (`tap`), dải lụa giữ mảnh `10px` có mũi thoi & mờ mượt (`hold`), dây nối hợp âm 2 làn ngang sân khấu *Song Âm* (`isChord`), phán định thư pháp không viền, thẻ `Cầm Phổ` khung `scroll-title-plaque`, bộ đếm `resource-pill` + thanh tiến độ `slider-*-clean.svg`, dấu hạng `seal_red.png`, tự dọn synth khi `blur`/kết thúc; hiển thị sẵn làn rơi khi mở (`ready`) & cô lập phím pha `capture`; cửa sổ **`90ms` Perfect / `180ms` Good** (`1,800ms` tiếp cận); trọn bộ **`5` bản nhạc (`CAM_DAI_RHYTHM_CHARTS`)**: *Bình Sa Lạc Nhạn* (`bgm001`, 100 BPM, 71 nốt), *Tiếu Ngạo Thanh Phong* (`bgm002`, 112 BPM, 78 nốt), *Bích Thủy Tùng Đào* (`bgm004`, 116 BPM, 78 nốt), *Dạ Vũ Độc Chước* (`bgm007`, 104 BPM, 71 nốt), *Giang Hồ Tàn Ảnh* (`bgm012`, 124 BPM, 88 nốt). | Sàn nền hạng `C` **`60` EXP `cam_nghe` + `14` Tâm Trạng** (kể cả kết thúc nhanh `finishEarly`), scale theo hạng `C → S` lên tối đa **`90` EXP + `24` Tâm Trạng**, cộng **`+1` Tinh Thông `amluat`** và **mở khóa 1 trong 5 bản BGM**! |
| **`Kỳ Bàn`** (`art_ky_nghe`) | `src/core/homestead/KyBanGomokuEngine.ts` + `KyBanCaroModal.vue` | **Cờ Ngũ Tử / Caro `15×15` (`KY_BAN_BOARD_SIZE = 15`, 5 điểm sao Thiên Nguyên & Tứ Giác) đấu AI thuần TypeScript:** Nối đủ 5 quân liên tiếp để thắng (hỗ trợ nút nhận thua/kết thúc nhanh vẫn giữ sàn thưởng). | **Thua / Nhận thua:** `60` EXP `ky_nghe` + `14` Tâm Trạng.<br>**Hòa:** `72` EXP + `18` Tâm Trạng.<br>**Thắng:** `90` EXP + `22` Tâm Trạng.<br>Luôn cộng **`+1` Tinh Thông `amkhi`** + cuộn **`wuXingRoll01`** (`+0..2` `Ngộ Tính`). |

---

## 3. An Toàn Kinh Tế, `13 Minh Ký` & Save `sixArtsHomestead`

1. **Không phải máy in Bạc:** Bán nông/thủy sản cho NPC đi qua `SilverLedger` + `FIFO Escrow`; bán lên Chợ P2P Online (`8` endpoint Supabase, `10%` thuế, `2%` cọc / `0%` Thương Gia) chịu `0` trần `1,500`/ngày.
2. **Trần tiêu thụ Đan Lục Căn vĩnh viễn (`0/12`):** Kẹp cứng trong trần Tầng 0 của từng Cảnh Giới (`UnitStatAssembler.ts`).
3. **`13 Minh Ký`:** Hoạt động Vân Tê Đảo ghi nhận emitter telemetry (`khi/dan/tuu/cam/thao`), **thuần `100%` silent telemetry (`0` chỉ số L6, `0` thưởng nghề/offline/pity)**.
4. **Save Contract (`sixArtsHomestead`):** Lưu `sixArts` (`0..200`), `plots[6]` (`plot_1..plot_6`), `homesteadLevel: 1`, `musicChessPavilion` (`camDaiNextAvailableAtMs`, `kyBanNextAvailableAtMs`, `unlockedBgmTrackIds`, `selectedBgmTrackId`), và `activePveConvoyState`.
