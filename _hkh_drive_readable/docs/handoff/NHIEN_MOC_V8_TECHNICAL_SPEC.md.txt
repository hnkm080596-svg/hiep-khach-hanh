# Thông Số Kỹ Thuật Bản v8 (`Nhiên Mộc Từ Bi Đao`) & Sổ Tay Lỗi Đã Giải Quyết

> Tài liệu tham chiếu kỹ thuật chính xác cho Cloud Agent khi tiếp tục tinh chỉnh **Thiếu Lâm #3** và xây dựng **Võ Đang #1 (`Thái Cực Vô Chiêu`)**.

---

## 1. Bảng Đo Quỹ Đạo Lưỡi Đao 240-FPS (`#737` — `hero_anim_thieu_lam_dao.glb` + `wp3001a_saber.glb`)

**Quy ước hệ tọa độ Three.js (Hero-Local Space):**
- **`+Z`**: Thẳng phía trước hướng mục tiêu | **`+Y`**: Lên trời | **`+X`**: Bên **TRÁI** của Hero (`-X` là bên **PHẢI**).
- **`localOffset`**: `[rightM, yM, fwdM]` (với `rightM = -threeX`, xoay theo `heroAimYawRad` trong `ws3dVfxShaolinSaber.ts`).
- **Yaw (`atan2(x, z)`):** `0°` = thẳng trước `+Z`, `-90°` = bên phải Hero, `+90°` = bên trái Hero (`R → L` tăng dần; `L → R` giảm dần).
- **`golden_crescent_blade`** (`src/game/ws3d/ws3dGoldenCrescentMesh.ts`): Bán kính ngoài `R = 1.00m`, cung `155°` (`±77.5°` quanh `+Z`), mép cắt hướng `+Z`. Dùng **`startYawRad` → `endYawRad` (clamped)** thay vì quay tự do bằng `rotSpeedRad` để tuyệt đối không xoay vòng ra sau lưng Hero!

| Clip (`animFrames @ 24fps`) | Vùng cắt thực tế `[start..peak..end]` | Chiều quét | `localOffset [right, y, fwd]` | `tipR` | `'YXZ'` `tiltDeg` | Clamped Yaw (`start → end`) | `delaySec` |
|---|---|---|---|---|---|---|---|
| `attack_nm_tu_bi_1` (`24f`) | `f5.4 .. f6.0 .. f7.6` (`0.225..0.317s`) | `R → L` | `[-0.21, 1.13, +0.40]` | `1.26m` | `[+10.7, 0, -27.3]` | `-48° → +32°` | `0.19s` |
| `attack_nm_tu_bi_2` (`24f`, chain skip `3f`) | `f6.7 .. f7.3 .. f7.7` (chained `0.154..0.196s`) | `L → R` | `[+0.32, 1.12, +0.15]` | `0.97m` | `[+17.2, 0, +29.3]` | `+46° → -38°` | `0.13s` |
| `attack_nm_tu_bi_3` (`28f`, chain skip `2f`) | `f6.3 .. f6.6 .. f6.9` (chained `0.179..0.204s`) | `R → L` | `[-0.15, 0.95, +0.30]` | `1.31m` | `[+11.8, 0, -11.3]` | `-52° → +56°` | `0.16s` |
| `skill_nm_nhat_thiem_reappear` (`22f` — **Normal `W` single slash!**) | `f5.4 .. f5.7 .. f5.9` (`0.225..0.246s`) | **`L → R`** *(draw-slash thấp trái → cao phải)* | `[+0.25, 1.05, +0.25]` | `1.07m` | `[+22.0, 0, -12.5]` | `+40° → -44°` | `0.19s` (wave `0.22s`, `y=0.94m`) |
| `skill_nm_tu_bi_roar` (`50f` — **`2C` `gl_skill_single_054`**) | Tụ khí `f08..f22`, **đỉnh gầm `f24` (`1.000s`)**, về `0B` `f41..f49` | Gầm tại chỗ | Grounded `y=0`, `maxRotDiff=0.041°` | — | — | — | Shockwave `0.96s`, impulse `0.98s` |
| `attack_nm_phach_tuyet_1` (`22f`) | 2 cắt: `f5.0..6.4` (`R→L`) & `f11.6..12.7` (`L→R`) | Đôi `R→L / L→R` | `[+0.23, 1.02, +0.41]` | `1.07m` | `[+29.8, 0, -26.6]` / `[+15.1, 0, +9.3]` | Đôi kéo nhanh `0.18s` | `0.00s` / `0.08s` |
| `attack_nm_phach_tuyet_2` (`22f`) | `f6.8..7.7` (`R→L`) + `f13.2..15.2` | Đôi `R→L / L→R` | `[+0.34, 0.93, +0.18]` | `1.07m` | `[+16.6, 0, +13.6]` | Đôi kéo nhanh `0.18s` | `0.00s` / `0.08s` |
| `attack_nm_phach_tuyet_3` (`28f`) | `f8.8..10.7` (`R→L`) | Chéo nặng | `[+0.17, 1.37, +0.18]` | `1.08m` | `[+25.5, 0, -46.6]` | Đôi kéo nặng `0.22s` | `0.00s` / `0.08s` |

---

## 2. Hợp Đồng Khai Báo Mới Đã Hoàn Thiện Ở Core & 3D (`#724`, `#730`, `#739`, `#740`)

### A. Core (`src/core/**` — 0 nhánh `skillId`/`sectId`, `EntityVitalsSystem` độc quyền vitals)
- **`src/core/combat/EntityVitalsSystem.ts`:**
  - `setEffectiveMaxHpReduction(target, fraction, sourceId?)` quản lý `unreducedMaxHp`, `effectiveMaxHpReductionFraction` (kẹp `[0..0.75]`), cập nhật `maxHp` và kẹp `currentHp >= 1`.
  - `syncStatCeilings(target)` giữ nguyên tỷ lệ giảm `effectiveMaxHpReductionFraction` khi đồng bộ chỉ số.
- **`src/core/contracts/combat.ts` & `combatVfx3d.ts`:**
  - `GROUND_AURA_KINDS = ['swastika_golden']`, `DEBUFF_VISUAL_KINDS = ['lotus_five_petal']`.
  - `skillTransformBuffSpecSchema`: `nonLethalFloorHp`, `selfNonLethalFloorHp`, `unresistableEffects`, `groundAuraKind`, `onHitMaxHpShredSpec`.
  - `skillStageDeliverySpecSchema`: `secondaryProjectileSpec` (`skillSecondaryProjectileSpecSchema` với `delaySec`, `powerRatio`, `breakDamage`, `projectileSpec`, `vfx3d`, `burstKind`), `suppressPrimaryMaxHpShred`, `returnToOriginAfterSec`, `returnBurstKind`.
  - `combatSkillDefSchema`: `isPassiveSlot`, hạ min `stageCadenceSec`/`fixedCadenceSec` xuống `0.20s` (giữ `MIN_EXPLICIT_STAGE_CADENCE_SEC = 0.22` trong `CombatTiming.ts`).
- **`src/core/contracts/worldRuntime.ts`:**
  - `actorDebuffVisualSchema`: `{ debuffId, visualKind, stacks, maxStacks, completed?, maxHpReductionPercent? }`.
  - `WorldActorVisualState`: `groundAuraKind?`, `activeDebuffs?`.
  - `WorldSkillSlotHudState`: `isPassive?` (nối với huy hiệu vàng `Bị Động` trong `src/components/world/SkillBarHud.vue`).
- **`src/core/world-combat/WorldCombatEnemyAi.ts`:**
  - `dummyOutOfCombatSec` chạy thuần theo `ctx.dtSeconds` (`>= 3.5s` mới gọi `onEnemyLeaveCombat` + `onRefillDummy`, reset về `0` khi trúng đòn ở `WorldCombatHitResolver.ts` & `WorldCombatM4Helper.ts`).
- **`src/core/sect/modules/thieu_lam/nhienMocTuBiSkills.ts`:**
  - Normal `[1]` `tu_bi_dao_phap`: `0.46 / 0.36 / 0.85s`, `comboCycleCooldownSec: 0.55`.
  - Normal `[2]` `phuc_ma_lien_hoan_tram`: 1 stage duy nhất (`skill_nm_nhat_thiem_reappear`, `75%` cận chiến `melee_arc 165° / 118px`, `24` Break) + `secondaryProjectileSpec` (`25%`, `delaySec: 0.22`, `360 px/s`, `r=54`, `pierce=4`, `nm_bat_phuong_wave`).
  - `[3]` `bat_dao_tram_anh`: Stage 1 vanish + `dash_strike` (`0.5s` I-frame, 2 nhát chữ `X`) → Stage 2 reappear cleave + `returnToOriginAfterSec: 0.72` (`nm_nhat_thiem_return`, tự hủy nếu bấm `[Q]` Parry).
  - `[4]` `nhien_moc_phan_thien_dao`: `skill_nm_tu_bi_roar` (`50f`, `contactFrame: 24`), `12.0s` buff (`1.85×`, `nonLethalFloorHp: 1`, `selfNonLethalFloorHp: 1`, `unresistableEffects: true`, `weaponAuraKind: 'golden_flame_blade'`, `groundAuraKind: 'swastika_golden'`, `onHitMaxHpShredSpec` `kim_sat` `-5% × 5`, override `[1]`/`[2]`/`[3]`).
  - Empowered `[1]` `phach_tuyet_kim_dao`: `0.28 / 0.26 / 0.36s`, `comboCycleCooldownSec: 0.30`, `repeatHitSpec.intervalSec: 0.10`.
  - Empowered `[2]` `khai_thien_xich_viem_hoang_kim`: `suppressPrimaryMaxHpShred: true` + `secondaryProjectileSpec` 5 luồng hình nón (`spreadCount: 5, spreadAngleDeg: 52`, `420 px/s`, `r=34`, `delaySec: 1.58`, `nm_khai_thien_vertical_wave`) cộng `1..5` tầng `Kim Sát` theo đúng số luồng trúng mục tiêu!
  - Empowered `[3]` `kim_sat_thien_lien`: `isPassiveSlot: true` (no-op khi bấm cast).

### B. 3D Presentation (`src/game/ws3d/**`)
- `ws3dGoldenCrescentMesh.ts`: Hình khối lưỡi bán nguyệt 3D `155°` có sống vát + shader `THREE.NormalBlending` 3 dải màu (`#fff8c8 → #ffc826 → #ff7d14`), dùng cho Auto `1B`, `W` melee/wave, `Phách Tuyết` scissor flurry, và 5 luồng dọc `nm_khai_thien_vertical_wave` (`rotation.z = PI/2`, `scale [2.05, 1.0, 1.85]`, `y = +1.25m`).
- `ws3dSpectralPhapTuong.ts`: Bóng mờ Pháp Tướng `1.65×` đồng bộ xương + vũ khí Hero bằng `THREE.MeshLambertMaterial` Fresnel.
- `ws3dWeaponAura.ts`: Hào quang lửa vàng chạy dọc toàn bộ `0.9442m` thân lưỡi `wp3001a_saber`.
- `ws3dDebuffVisuals.ts`: Pool 16 slot zero-GC hiển thị `1..4` cánh `tex_nm_lotus_petal.png` (`NormalBlending`, `renderOrder: 24`, nghiêng nở `15°` tại `y = +0.14m`); khi `completed === true` (đủ `5/5`) chạy chuỗi `0.75s` bùng sáng xoay nhanh (`3.8 rad/s`), bay lên (`+0.95m`) & bung tán (`+0.75m`) tan biến, rồi giữ ấn tròn `Kim Sát` đỏ-vàng gọn (`r = 0.78m`) + 2 hạt quay cho tới khi out-combat!
- `ws3dVfxShaolinSaber.ts` & `ws3dVfxShaolinSaberRecipes.ts`: Hỗ trợ `endYawRad`, `localOffset`, `anchor: 'origin'`, vòng `tex_nm_swastika_aura.png` (`3.5m × 3.5m` xoay `-1.15 rad/s`), và `nm_nhat_thiem_return` (chớp vàng ở cả điểm đi & điểm về).

---

## 3. Sổ Tay 7 Lỗi Kỹ Thuật Đã Giải Quyết (KHÔNG Bao Giờ Lặp Lại)

1. **`MeshBasicMaterial` trên `SkinnedMesh` làm shader chết im (tàng hình):** `MeshBasicMaterial` không định nghĩa `objectNormal` trong vertex shader trên `SkinnedMesh`. Phải dùng `THREE.MeshLambertMaterial` và đọc `transformedNormal` ngay sau `#include <defaultnormal_vertex>` (như trong `ws3dSpectralPhapTuong.ts`), đồng thời gọi `attachSpectralWeapon` bên trong `attachModularWeapon` khi vũ khí tải sau.
2. **`AdditiveBlending` + texture mờ (`tex_nm_slash_trail_gold.png`) bị bay màu dưới nắng trưa:** Trên nền cỏ sáng ban ngày hoặc vết nứt lửa `Khai Thiên`, `AdditiveBlending` biến thành đốm mờ trắng. Các đường chém chính & ấn debuff mặt đất (lưỡi bán nguyệt, Sen 5 Cánh) phải dùng `THREE.NormalBlending` (`toneMapped: false`, `renderOrder` cao hơn ground decal!).
3. **Quay `rotSpeedRad` tự do làm vệt chém xoay ra sau lưng Hero:** `11.5 rad/s × 0.42s = 277°` khiến lưỡi chém quay vòng ra sau gáy! Mọi đường chém cận chiến phải dùng `startYawRad → endYawRad` (clamped) kết hợp `localOffset` đo thực tế từ GLB xương `ha_Hand_R`.
4. **Wall-clock `nowMs` làm Mộc Nhân reset HP & mất debuff giữa combo:** Trong khung hình chậm hoặc chụp Playwright từng frame, `Date.now() - lastCombatTimestampMs >= 3500` kích hoạt khi thời gian game mới trôi `0.4s`! Luôn dùng biến tích lũy `dtSeconds` (như `dummyOutOfCombatSec`).
5. **Khung `f_0000.jpg` trong Playwright manual-RAF gây ảo giác giật lùi:** Trước khi RAF đóng băng hoàn toàn, khung 0 còn lưu vị trí của clip trước. Luôn settle `window.__STEP_EXACT__(12, 32)` trước khi chụp VÀ bỏ `files = files[1:]` khi đóng gói GIF.
6. **Không ghép prefab lỗi Unity khi preview buff:** `swastika_y` quad vuông hay `hand_light_ball_y_02_loop` có viền vuông/cục tròn xấu. Luôn đảm bảo texture VFX có `borderMaxAlpha == 0` (kiểm tra bằng Pillow trước khi đưa vào `public/assets/ws3d/vfx/textures/`).
7. **Unity 6.3 Linux Headless (`Graphics.Blit`):** Trên GCE Ubuntu GPU L4, chạy `DISPLAY=:0 unity-editor -batchmode` **KHÔNG có `-nographics`** khi bake/render dùng `Graphics.Blit`; chỉ dùng `-nographics` cho build server ML-Agents thuần túy.
