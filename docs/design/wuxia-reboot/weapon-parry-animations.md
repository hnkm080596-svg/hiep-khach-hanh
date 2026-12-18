# Quy Chuẩn `[Q] Phản Kích` Nội Tại (`Thái Cực Kiếm` / `Thái Cực Quyền`) & Hoạt Ảnh Theo `6` Khóa Vũ Khí (`v3.4`)

> **Phiên bản:** `v3.4 — Attack Speed, 2-Slot Combat & 14 Realtime Heart Methods` | **Tham chiếu code:** `src/core/combat/`, `src/core/world-combat/WorldCombatCastHelper.ts`, `src/data/xinfa/v3MartialSkillsCatalog.ts` | **Liên chương:** [08 — Chiến Đấu 2 Ô & `[Q]` Nội Tại](./08-martial-arts-combat-heart-methods.md), [10 — Tốc Độ Đánh & Phản Kích](./10-combat-pipeline-stats-elements.md), [17C — Võ Đang Thái Cực](./17c-sect-02-vo-dang.md).

> **Quy Tắc Bất Biến `v3.4` (Phản Kích `[Q]` Nội Tại — `0` Basic Guard, `0` Lắp Tay):**
> - `[Q] Phản Kích` **KHÔNG phải ô lắp chiêu thủ công** và **KHÔNG có Basic Weapon Guard fallback**.
> - Tạm thời **CHỈ 2 Trấn Phái Kỹ Võ Đang là `vo_dang_thai_cuc_kiem` (*Thái Cực Kiếm Pháp*) và `vo_dang_thai_cuc_quyen` (*Thái Cực Quyền*)** sở hữu `hasIntrinsicParry: true`. Khi trang bị vào ô `[1] Auto` cùng đúng binh khí, `slotQ` tự động dẫn xuất và hiện mini-diamond `[Q]` trên HUD; mọi chiêu `[1]` khác ẩn `[Q]`.
> - Hoạt ảnh `[Q]` luôn giữ nguyên tốc độ phát `animTimeScale = 1.0x` (không bị bóp méo cửa sổ canh đòn bởi `Tốc Độ Đánh`).

---

## 1. Quy Tắc Ngắt Cưỡng Bức `[Q]`, Khóa Vũ Khí & Rơi Về Đỡ Cơ Bản (Locked Core Behavior)

1. **Tương thích Luật Lắp Tự Do & Khóa Vũ Khí Lúc Cast (`Strict Weapon Lock`, Ch. #08):**
   - Người chơi lắp **bất kỳ võ kỹ `[Q]` nào đã học** vào ô `[Q]`. Khi bấm **`[Q]`**, `WorldCombatRuntime` kiểm tra `equippedWeaponType` khớp `requiredWeaponTypes` của chiêu (hoặc `['any']`).
   - **Quy tắc rơi êm chống chết oan (`v3.1.1` — đồng bộ `08 §2`):** Nếu cầm sai loại vũ khí, hệ thống **từ chối kích hoạt võ kỹ `[Q]` đó** (không trừ MP/CD, hiện nhãn `wrong_weapon`), đồng thời **rơi êm về thế Cách Đỡ Cơ Bản (`Basic Weapon Guard`, cửa sổ `0.15s` Perfect Parry)** đúng theo loại vũ khí đang cầm trên tay!
2. **Ngắt cưỡng bức tức thì khi bấm `[Q]` (`tryActivateParry` trong `WorldCombatRuntime.ts`):**
   - Hủy ngay mọi chiêu **Kênh Dẫn (`Channeling`)** đang chạy (*Phong Ma Toàn Trượng*, *Bích Hải Khúc* — xóa chậm di chuyển, ngừng gạt đạn đạo và hủy finisher xếp hàng). **Lưu ý:** Tự người chơi bấm `[Q]` hoặc `[3] E` hủy *Bích Hải Khúc* là **hủy chủ động an toàn — KHÔNG kích hoạt phạt `Âm Khí Phản Phệ`** (chỉ phạt khi bị **địch** ngắt ngang!).
   - Xóa toàn bộ nhịp `multi_hit_sequence` đang chờ (`pendingMultiHitStages`), đặt `attackPoseRemainingSec = 0`, `activeAnimClip = null` và mở khóa hướng nhìn ngay lập tức.
3. **Chuỗi Đỡ Đòn → Tuyệt Đỡ (`Perfect Parry`, `0.15s` Cố Định) → `Xử Quyết!`:**
   - **Cửa sổ `[Q]` Perfect Parry luôn khóa cứng `0.15s`** cho mọi môn phái & mọi loại vũ khí (kiểm tra TRƯỚC Né thụ động ở Bước 4 Ch. #10 để không bao giờ bị Né cướp phản kích!). Khác với Đỡ Bị Động (`40%` Ngoại Công), `[Q]` Perfect Parry chặn **`100%`** đòn địch (kể cả Nội Công) và hồi Chân Khí.
   - *(Lưu ý ranh giới với Võ Đang `17C`: Cửa sổ thế phản đòn `1.0s` của Võ Đang thuộc chiêu chủ động **`[2] W` (*Vòng Tròn Thái Cực*)**, KHÔNG làm sai lệch cửa sổ `0.15s` của `[Q]`!)*
   - Khi `Perfect Parry` phá vỡ Break Bar của mục tiêu thường (non-boss), nhân vật nối chuỗi sang hoạt ảnh **`Xử Quyết!` (`Execute`)** đúng lớp vũ khí; Boss miễn nhiễm 1-hit, chuyển sang **Choáng Phá Thế `3.5s` (`+35%` Sát thương nhận)**.

---

## 2. Bảng Tuyển Chọn Hoạt Ảnh `6` Nhóm Vũ Khí Cổ Long (`6` Tinh Thông Vũ Khí `v3.1.1`)

*(Chỉ điền tên clip khi người chơi / chủ dự án đã kiểm duyệt thị giác 1:1 qua WS3D capture; `ws3dActorLayer.ts` ánh xạ đúng 6 khóa chuẩn dưới đây.)*

| Nhóm Vũ Khí (`WeaponType` — `6` Tinh Thông) | Nhãn Tiếng Việt | Clip Cách Đỡ / `Xử Quyết!` | Trạng thái |
|---|---|---|---|
| `con` *(Trường Côn / Thương)* | Thương / Côn | **`gl_skill_both_012` (*Hồi Mã Côn*)** | **Locked** |
| `quyen` *(Quyền / Chưởng / Chỉ)* | Quyền / Chưởng | *Chờ duyệt qua WS3D capture* | Pending |
| `kiem` *(Trường Kiếm)* | Kiếm | *Chờ duyệt qua WS3D capture* | Pending |
| `dao` *(Giới Đao / Đại Đao)* | Đao | *Chờ duyệt qua WS3D capture* | Pending |
| `amkhi` *(Ám Khí / Châm / Nhuyễn Tiên `[PROC]`)* | Ám Khí | *Chờ duyệt qua WS3D capture* | Pending |
| `amluat` *(Ngọc Tiêu `wp7012` / Cổ Cầm / Quạt Âm Luật)* | Âm Luật | *Chờ duyệt qua WS3D capture* | Pending |
