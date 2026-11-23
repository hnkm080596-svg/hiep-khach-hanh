# Khảo Sát Thực Nghiệm `AssetBundles/effects` (Cổ Long Phong Vân Lục) & Chiến Lược VFX Võ Hiệp 3 Nguồn

**Ngày khảo sát:** 2026-11-21
**Nguồn đọc chỉ-đọc:** `AssetBundles/effects` (`779,592,411` bytes, `sha256: c3734058247e46ae6e9bd8bdab7d3ccdca7f3c8e3146e9a6cdd8ef1124bb958d`, đọc bằng `UnityPy 1.25.4`).

---

## 1. Thống kê tổng quan trong bundle `effects`

| Chỉ số | Giá trị đo được |
|---|---|
| Tổng object trong serialized bundle | `153,090` |
| Tổng entry container | `7,171` |
| **Số prefab `.prefab` duy nhất** | **`2,187`** |
| `ParticleSystem` / `ParticleSystemRenderer` | `12,419` |
| `Texture2D` | `849` |
| `Mesh` | `900` |
| `AnimationClip` | `654` |
| `PlayableDirector` | `559` |
| `TrailRenderer` | `74` |
| `Shader` | `72` (Unity Built-in Render Pipeline) |

Phân bố thư mục chính:
- `assets/effects/effect_prefab/0_atk_effect_g`: `1,513` prefabs
- `assets/effects/effect_prefab/0_vfx`: `390` prefabs
- `assets/effects/effect_prefab/0_hit_effect_g`: `165` prefabs
- `assets/effects/effect_prefab/fxville_bloodpack`: `78` prefabs
- `assets/effects/effect_prefab/weapon_trail`: `22` prefabs
- `assets/effects/effect_prefab/0_interactive`: `13` prefabs
- `assets/effects/effect_prefab/0_fly_effect_g`: `3` prefabs

---

## 2. Phân loại theo nhóm hiệu ứng Võ Hiệp

- **Kiếm khí / Đao quang / Chém (`daoguang` / `slash` / `sword`):** `190` prefabs (nhiều biến thể vệt chém 180/360 độ, kiếm ảnh).
- **Va chạm & bùng nổ (`hit`):** `176` prefabs (`hit_flash`, `bighit03`, `hit_flower_*`, `hit_orange_*`).
- **Phong / Kình lực xoay (`wind`):** `116` prefabs (`wind_spin`, `distor_wind`).
- **Huyết (`blood`):** `100` prefabs (`blood_erupt_r`, `blood_shockwave_*`, `fxville_bloodpack`).
- **Băng / Thủy (`ice` / `water`):** `77` băng + `66` thủy (`arrow_rain_ice`, `ground_crack_ice`, `water_splashes`).
- **Hỏa / Lôi (`fire` / `thunder`):** `61` hỏa + `12` lôi (`fire_ball_*`, `electric_thunderball_*`).
- **Hoa đào / Phi diệp (`flower`):** `54` prefabs (`butterfly_flower_sector_y`, `distortion_smoke_flower_petal_*`, `hit_flower_pink_*`).
- **Độc chướng (`poison`):** `26` prefabs (`groundsmoke_poison_*`, `poisoning_pp_loop`).
- **Ám khí / Phi đao / Tiễn (`blade` / `knife` / `arrow`):** `27+` prefabs (`flying_blade_wp5003a`, `knife_fly_*`, `vfx_phoenix_tail_arrow_*`).
- **Buff / Debuff / Hộ thuẫn (`buff` / `shield`):** `10` buff + `11` shield.
- **Sóng âm / Chấn động (`circle_sound_wave` / `shockwave`):** `circle_sound_wave_w*` + hàng chục shockwave khớp kỹ năng Sáo / Đàn.
- **Thiếu hụt rõ rệt trong bundle:** chỉ có **`2` prefab mực thực sự** (`block_inksparks.prefab`, `block_inksparks_02.prefab`) và **`3` prefab rồng** (`vfx_dragon_dash_attack`, `vfx_dragon_spin_attack*`).

Shader cốt lõi phát hiện được (BiRP): `Hovl/Particles/SwordSlash`, `Hovl/Particles/ShockWave`, `ERB/Particles/Add_CenterGlow`, `ERB/Particles/DissolveNoise`, `KriptoFX/RFX1|RFX4/Particle`, `AboutVFX/GhostTrail`, `Custom/DissolveBurn02`.
*(Nếu render từ Unity bằng `BakeWuxiaShowcase`, cần project Unity BiRP tương ứng hoặc chuyển texture/atlas sang Blender/Phaser cho các shader custom không giải mã trực tiếp).*

---

## 3. Kết luận kiến trúc: Kết hợp 3 nguồn VFX

1. **Video AI (Google Flow / Veo -> `video_to_vfx_flipbook.py`) cho Tuyệt kỹ signature & Thủy Mặc:**
   - Rất mạnh ở **Rồng vàng Hàng Long**, **vòng Thái Cực thủy mặc**, **cuồng phong hoa đào / tàn ảnh** — đúng phần mà bundle `effects` thiếu nhất (chỉ 2 ink, 3 dragon).
   - Quy tắc bắt buộc: tạo trên **nền đen `#000000`** (`--mode luma-add`, tự khử viền biên `ADD`) hoặc **nền trắng `#FFFFFF`** (`--mode ink-white`). Không dùng chroma-key xanh lá cho hiệu ứng phát sáng.
2. **Bundle `effects` gốc (`779.6 MB`) cho hiệu ứng chuẩn góc `60 deg`:**
   - Chọn lọc hoa đào, ám khí, sóng âm tiêu/cầm (`circle_sound_wave_*`), buff/aura, slash chuẩn phối cảnh nhân vật.
3. **Procedural Phaser + PixelFX (`phaser-vfx-artistry`) cho phản hồi đánh nhẹ VRAM:**
   - Đường vệt chém bám tay, đường bay ám khí từ A -> B, vòng chấn động mặt đất ép `scaleY ~ 0.55`, tia lửa/cánh hoa rơi.
