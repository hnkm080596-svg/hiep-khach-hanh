# Weapon Parry (`[Q]` Cách Đỡ) & Perfect Parry Execute (`Xử Quyết!`) Animation Registry

## Universal Parry `[Q]` Force-Cancel Rules (Locked Core Behavior)

1. **Immediate Force-Cancel on `[Q]` Press:** Pressing `[Q]` Parry (`tryActivateParry` in `WorldCombatRuntime.ts`) immediately cancels:
   - Any active channeling skill (e.g., `Đạt Ma Trượng Pháp` spin channel — stops spinning immediately, removes channel movement slow, stops projectile reflection, and cancels any queued channel finisher such as `Hoành Tảo Lạc Diệp`).
   - All pending `multi_hit_sequence` stages (`pendingMultiHitStages`).
   - Any active attack pose/animation (`attackPoseRemainingSec = 0`, `activeAnimClip = null`) and target facing lock so the character snaps directly into the weapon-class Parry stance animation.
2. **Weapon-Class Parry -> Perfect Parry Execute Chain:**
   - Pressing `[Q]` plays the weapon-class **Parry Animation** matching `equippedWeaponType`.
   - When an incoming strike lands inside the **Perfect Parry (`Tuyệt Đở`, `0.15s`)** window and breaks a non-boss target's WWM Break Bar, the hero immediately chains straight into the weapon-class **Execute (`Xử Quyết!`) Animation**.
   - Bosses remain immune to `Xử Quyết!` and enter their `3.5s` `+35%` Vulnerable Break Stun instead.

## 5-Weapon Animation Selection Table

Only populate entries once explicitly approved by the user during skill reviews. Scout remaining empty weapon classes when entering the dedicated Weapon Parry/Execute phase.

| Weapon Class (`WeaponQualificationKey`) | Vietnamese Label | Parry / Perfect Parry Execute Clip | Status |
|---|---|---|---|
| `spear_staff` | Thương / Côn | **`gl_skill_both_012` (*Hồi Mã Côn*)** | **Locked** |
| `fist` | Quyền / Chưởng | *Chờ user chọn* | Pending |
| `sword` | Kiếm | *Chờ user chọn* | Pending |
| `saber` | Đao | *Chờ user chọn* | Pending |
| `hidden_flute` | Ám Khí / Quạt / Tiêu | *Chờ user chọn* | Pending |
