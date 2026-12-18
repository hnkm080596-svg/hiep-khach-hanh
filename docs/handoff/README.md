# Cloud Agent Handoff — `Hiệp Khách Hành` (2026-11-25)

> **Đọc file này ĐẦU TIÊN khi tiếp quản trên GCP Cloud VM (`hkh-agent-vm`), Google Colab hoặc Antigravity Remote Agents.**
> Toàn bộ mã nguồn đang ở trạng thái **100% GREEN** sau checkpoint `#740` (`44/44` core + `34/34` ws3d targeted tests PASS, `0` lỗi TS/ESLint/depcruise/knip/qa:check).

---

## 1. Mục Lục Bộ Hồ Sơ Bàn Giao (`docs/handoff/`)

| File | Mục đích cho Cloud Agent |
|---|---|
| [README.md](./README.md) | Điểm khởi đầu, bản đồ môi trường Cloud, danh sách việc cần làm ngay theo thứ tự ưu tiên |
| [CONVERSATION_STATE_AND_DECISIONS.md](./CONVERSATION_STATE_AND_DECISIONS.md) | Toàn bộ lịch sử quyết định, sở thích/nguyên tắc làm việc của User, bảng trạng thái các Tâm Pháp đã chốt & đang làm |
| [NHIEN_MOC_V8_TECHNICAL_SPEC.md](./NHIEN_MOC_V8_TECHNICAL_SPEC.md) | Thông số kỹ thuật chi tiết bản v8 vừa code xong (`#737/#739/#740`), bảng đo 240-FPS lưỡi đao, và danh sách lỗi kỹ thuật đã giải quyết để KHÔNG bao giờ lặp lại |
| [consult_04_vo_dang_thai_cuc_vo_chieu.md](./consult_04_vo_dang_thai_cuc_vo_chieu.md) | Bản sao di động bảng tham vấn 1:1 gốc Cổ Long cho **Võ Đang Phái #1 (`Thái Cực Vô Chiêu`)** (đủ 29 kiếm `wp2001a..wp2029a` & mã chiêu `0A/0B`, `1A/1B`, `2A–2D`, `3A–3D`, `4A–4D`, `PE-A/PE-B`) |
| [vo_dang_thai_cuc_manifest.json](./vo_dang_thai_cuc_manifest.json) | Manifest peak-frame & danh sách 9 GIF đối chiếu của Võ Đang #1 |
| [CLOUD_CAPTURE_PLAYBOOK.md](./CLOUD_CAPTURE_PLAYBOOK.md) | Script quay live sân tập **Mộc Nhân Bất Tử** (Playwright + Pillow GIF packer) đã đổi sang chuẩn Linux/env-var để Cloud Agent chạy ngay ra bộ GIF v8 |
| [WUXIA_READY_LIBRARY_GUIDE.md](./WUXIA_READY_LIBRARY_GUIDE.md) | Đặc tả thư viện **Wuxia Ready Library** (`colong` + `halac`): cấu trúc thư mục, schema `.npz` / `weapons_calib` / `timelines_catalog`, remap shader 0-magenta, quy trình Zero-Unity Cloud Agent & 5 cổng kiểm duyệt QA |
| [COLONG_RIG_ANIM_COMPATIBILITY_NOTICE.md](./COLONG_RIG_ANIM_COMPATIBILITY_NOTICE.md) | Kiểm toán & Notice tương thích Rig/Animation Cổ Long (`3,892` clips, `39` GLBs, `236` avatars) phục vụ tách Modular 3D → Pixel HD-2D |

---

## 2. Bản Đồ Môi Trường Cloud (Theo `.agents/rules/cloud-environment.md` & `infra/cloud/README.md`)

Luôn đọc đường dẫn từ biến môi trường (tuyệt đối không hardcode `E:\...` hay `C:\Users\...`):

| Khái niệm | Biến môi trường | Mặc định GCE Ubuntu VM (`hkh-agent-vm`) | Mặc định Google Colab |
|---|---|---|---|
| Git Repo Root | `CLOUD_REPO_ROOT` | `/home/$USER/repos/hiep-khach-hanh` | `/content/repos/hiep-khach-hanh` |
| Google Drive 30 TB Root | `CLOUD_DRIVE_ROOT` | `/mnt/gdrive/HiepKhachHanh_Cloud` | `/content/drive/MyDrive/HiepKhachHanh_Cloud` |
| Fast Local NVMe/SSD Scratch | `CLOUD_SCRATCH_DIR` | `/home/$USER/work_scratch` | `/content/work` |
| GuLong AssetBundles (23.1 GB, Read-Only) | `GULONG_ROOT_DIR` / `WUXIA_BUNDLES_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full` (`.../AssetBundles`) | `$CLOUD_DRIVE_ROOT/00_raw_archives/gulong_full` |
| Quy Coc Bat Hoang (28.3 GB, Read-Only) | `QCBH_ROOT_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/qcbh` | `$CLOUD_DRIVE_ROOT/00_raw_archives/qcbh` |
| Wandering Sword (Read-Only) | `WANDERING_SWORD_ROOT_DIR` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` | `$CLOUD_DRIVE_ROOT/00_raw_archives/wandering_sword` |
| Art Source & Google Flow Raw Audio | `CLOUD_ART_SOURCE` / `CLOUD_AUDIO_FLOW_RAW` | `$CLOUD_DRIVE_ROOT/01_art_source` (`.../audio/flow_raw`) | `$CLOUD_DRIVE_ROOT/01_art_source` |
| Published Asset Mirror | `CLOUD_ASSETS_MIRROR` | `$CLOUD_DRIVE_ROOT/03_published_assets` | `$CLOUD_DRIVE_ROOT/03_published_assets` |

**Lưu ý vận hành VM Dual-Mode:**
- **CPU Mode (`e2-standard-4` Spot, ~$0.05/hr — mặc định):** Code, Swarm `/teamwork`, `UnityPy`, đóng gói GLB (`scripts/proto/*.py`), `vitest`, `npm run verify`.
- **GPU Mode (`g2-standard-4` Spot, 1× NVIDIA L4, ~$0.52/hr):** Bật bằng `switch_vm_mode.sh gpu` khi chạy `DISPLAY=:0 unity-editor -batchmode` (KHÔNG truyền `-nographics` nếu cần `Graphics.Blit`), Blender 5.2 EEVEE, hoặc Playwright WebGL phần cứng.
- **Nhạc game:** Chỉ dùng **Google Flow / Flow Music** (`25,000` Flow credits/tháng) rồi master bằng `infra/cloud/audio/process_flow_audio.py` hoặc Colab `04_flow_audio_mastering.ipynb`. KHÔNG dùng credit GCP/Gemini API để sinh nhạc.
- **Không đặt** Unity `Library/`, `Temp/`, `Obj/`, `node_modules/` trực tiếp trên Google Drive FUSE mount.

---

## 3. Việc Cần Làm NGAY Khi Cloud Agent Bắt Đầu

### Bước 1 — Quay Live Dojo v8 & Trình User Duyệt **Thiếu Lâm #3 (`Nhiên Mộc Từ Bi Đao`)**
Toàn bộ 5 yêu cầu nâng cấp mới nhất của User ở phiên cuối **ĐÃ CODE XONG 100% & TEST XANH (`#737`, `#739`, `#740`)** — chỉ còn bước **quay live GIF v8 trên sân tập Mộc Nhân** để User nghiệm thu:
1. Auto `[1]` (`1B`): Đã đo 240-FPS (`#737`) & khóa vệt chém `golden_crescent_blade` bằng `endYawRad` + `localOffset` ôm sát lưỡi `wp3001a` (hết quay ra sau lưng!).
2. `W` (`[2]` thường): Gộp thành **1 nhát chém duy nhất** (`skill_nm_nhat_thiem_reappear`, `L → R` draw-slash, `75%` cận chiến) + `secondaryProjectileSpec` (`delaySec: 0.22`) phóng đúng 1 lưỡi bán nguyệt vàng nằm ngang (`25%`) từ đúng mép đao.
3. `E` (`[3]` Thân Pháp — *Từ Bi Nhất Thiểm*): Thêm `returnToOriginAfterSec: 0.72` tự **trả Hero về đúng vị trí cũ** sau khi chém nổ chữ X + hiệu ứng blink vàng `nm_nhat_thiem_return` (và tự hủy nếu bị ngắt bằng `[Q]` Parry).
4. Auto tiến hóa `[1]` trong `R` (*Phách Tuyết Kim Đao*) + **Sen 5 Cánh → `Kim Sát` Debuff**:
   - Đẩy nhịp `Phách Tuyết` lên cực nhanh (`0.28 / 0.26 / 0.36s`, cycle CD `0.30s`, `repeatHitSpec` `0.10s`) kèm lưỡi bán nguyệt chữ X sắc nét (`NormalBlending`).
   - Khi tích đủ 5 cánh (`completed: true`), **5 cánh Sen Vàng bung nở rực sáng, xoay nhanh, bay bổng & tan biến thành ánh vàng (`0.75s`)**, chuyển sang ấn debuff **`Kim Sát`** gọn đẹp (`-25%` Max HP tới khi out-combat, `EntityVitalsSystem` giữ độc quyền sửa vitals).
5. `W` tiến hóa trong `R` (*Khai Thiên Xích Viêm Hoàng Kim*): Bổ xuống phóng ra **5 luồng đao khí dọc hình nón (`spreadCount: 5, spreadAngleDeg: 52`)** — mỗi luồng trúng độc lập cộng `+1` tầng `Kim Sát` (**"trúng càng nhiều add càng nhiều"**, 1 luồng `+1` tầng → áp sát 5 luồng nổ ngay `5/5` tầng!).

**Lệnh chạy nhanh trên Cloud VM:**
```bash
# 1. Xác nhận repo sạch & tests mục tiêu xanh
npx vitest run src/core/world-combat/ThieuLamNhienMocSkills.test.ts src/game/ws3d/ws3dVfx.test.ts tests/architecture/ws3dAssets.test.ts
# 2. Bật Vite dev server (port 5173) và chạy script quay v8 trong docs/handoff/CLOUD_CAPTURE_PLAYBOOK.md
# 3. BẮT BUỘC mở ảnh proof PNG bằng read_file để tự kiểm duyệt bằng mắt trước khi gửi User!
```

### Bước 2 — Chốt Sổ Toàn Bộ Thiếu Lâm (CHỈ chạy SAU KHI User nhắn `"chốt Thiếu Lâm #3"`)
```bash
npm run verify && npm run test:e2e
```
*(Chính sách User: KHÔNG chạy full `verify` + `test:e2e` giữa các vòng sửa nhỏ; chỉ chạy đúng 1 lần sau khi User nhắn chốt.)*

### Bước 3 — Triển Khai **Võ Đang Phái #1 (`Thái Cực Vô Chiêu` · Kiếm · Hành Thổ)** Song Song
- Báo cáo tham vấn 1:1 đã xong tại [consult_04_vo_dang_thai_cuc_vo_chieu.md](./consult_04_vo_dang_thai_cuc_vo_chieu.md).
- Ngay khi User chọn các mã (`wp2*a`, `0A/0B`, `1A/1B`, `2A–2D`, `3A–3D`, `4A–4D`, `PE-A/PE-B`), **chia việc song song ngay lập tức**:
  - Worker 1 (`rig-packer`): Đóng gói kiếm `wp2*a` (`<= 500 KB`) + `hero_anim_vo_dang_kiem.glb` (`<= 1.2 MB`).
  - Worker 2 (`vfx-auditor`): Trích delta VFX Thái Cực / Bát Quái / Phi Kiếm giữ tổng pack VFX `< 7.8 MB`.
  - Worker 3 (`core-skill-impl`): Cài đặt `wudang_thai_cuc_vo_chieu` + cơ chế Âm↔Dương & `Tá Lực Đả Lực` đúng Rule A13 bên trong `src/core/sect/modules/vo_dang/`.
  - Worker 4 (`ws-engine`): Nối renderer 3D VFX Võ Đang trong `src/game/ws3d/`.
  - Worker 5 (`anim-cataloger`, tùy chọn chạy song song): Audit 1:1 **Võ Đang #2 (`wudang_luong_nghi_hoa_kinh` — *Lưỡng Nghi Hóa Kình*, `fist`)** ngay khi khóa Unity scratch trống!
