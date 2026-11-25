# Hướng dẫn Triển khai Hệ thống 100% Cloud — Headless Agent-Only (Zero Local Compute)

Bộ cấu hình dưới `infra/cloud/` thiết lập môi trường **Headless Agent-Only** (không cần Moonlight/Sunshine/Desktop GUI) cho dự án **Unity 6.3 LTS + Blender 5.2 LTS + Web 2.5D (`HiepKhachHanh`)** trên gói **Google AI Ultra 20x**. Toàn bộ Unity, Blender, MCP, build và test đều do **AI Agent tự chạy trên Cloud**; máy Windows chỉ mở trình duyệt / Antigravity App để nhắn tin giao việc.

---

## Bước 0 — Claim \$100/tháng Credit Google Cloud & Xin Quota GPU L4

1. **Claim \$100/tháng Developer Credits (trên tài khoản chủ gói Google AI Ultra 20x):**
   - Đăng nhập https://aistudio.google.com bằng **tài khoản Google cá nhân là chủ gói (Primary Subscriber)** của Google AI Ultra 20x *(lưu ý: thành viên nhận chia sẻ Family không claim được \$100 credit này — phải dùng đúng tài khoản đứng tên gói)*.
   - Vào mục **Billing / Developer Program** (hoặc https://developers.google.com/program) → kích hoạt **\$100/tháng Google Cloud / GenAI credits** và bật tự động áp dụng hàng tháng.
   - Kiểm tra tại https://console.cloud.google.com/billing → **Credits** xem \$100 đã hiện và xem danh mục dịch vụ áp dụng.
2. **Tạo GCP Project & Bật Cảnh báo Ngân sách (Budget Alert):**
   - Tạo 1 Project mới (ví dụ `hiep-khach-hanh-dev`) gắn Billing Account vừa tạo.
   - Vào **Billing → Budgets & alerts → Create Budget**: đặt mức **\$100/tháng**, cảnh báo email ở **50% (\$50)**, **80% (\$80)**, **95% (\$95)**.
3. **Xin Quota GPU NVIDIA L4 tại Singapore (`asia-southeast1`):**
   - Vào https://console.cloud.google.com/iam-admin/quotas → lọc `Compute Engine API` → gửi **Edit Quotas** lên `1` cho:
     - `GPUS_ALL_REGIONS` (Global) → `1`
     - `PREEMPTIBLE_NVIDIA_L4_GPUS` (`asia-southeast1`) → `1`
     - `NVIDIA_L4_GPUS` (`asia-southeast1`) → `1` *(dự phòng)*

---

## Bước 1 — Đẩy Code lên GitHub Private (~18.69 MB) & Đồng bộ 1 lần lên 30 TB Drive

### 1A. Đẩy mã nguồn gọn nhẹ lên GitHub Private
> **Lưu ý:** Nếu đang có phiên Swarm khác sửa dở file trong `src/`, chỉ commit riêng thư mục hạ tầng Cloud (không dùng `git add .` bừa bãi), rồi đẩy nhánh `master` lên GitHub Private:

```powershell
git add infra/cloud .agents/rules/cloud-environment.md .gitignore .gitattributes qa/lens-map.json
git commit -m "chore(cloud): add zero-local-compute GCP dual-mode and Colab automation"
gh repo create hiep-khach-hanh --private --source=. --remote=origin --push
```

### 1B. Upload 1 lần media nặng & 51.4 GB kho nguồn (`GuLong + QCBH`) sang 30 TB Google Drive
```powershell
winget install Rclone.Rclone
rclone config
# Chon: n -> Name: gdrive -> Storage: drive (Google Drive) -> Enter mac dinh -> dang nhap Google Ultra

.\infra\cloud\sync\upload_initial_drive.ps1 -DryRun
# Day art-source + public/assets + work (14.8 GB) + GuLong (23.1 GB) + QCBH (28.3 GB) trong 1 lenh tu noi tiep:
.\infra\cloud\sync\upload_initial_drive.ps1 -IncludeAllArchives
```

---

## Bước 2 — Khởi tạo Dual-Mode Headless Spot VM Singapore từ Trình duyệt

Mở **Google Cloud Shell** tại https://shell.cloud.google.com (không cần cài gì trên máy Windows):

```bash
git clone https://github.com/hnkm080596-svg/hiep-khach-hanh.git
cd hiep-khach-hanh/infra/cloud/gcp
cp cloud.env.example cloud.env
nano cloud.env   # Dien GCP_PROJECT_ID va luu (Ctrl+O, Enter, Ctrl+X)
chmod +x provision_vm.sh switch_vm_mode.sh
./provision_vm.sh
```

*(Mặc định tạo ổ đĩa cố định `hkh-agent-disk` với `auto-delete=no` và chạy ở chế độ **CPU Spot `e2-standard-4` ~\$0.05/giờ** — bạn có thể triển khai ngay kể cả khi chưa xin xong quota GPU L4!)*

### Chuyển đổi 1 lệnh giữa CPU (~\$0.05/giờ) ↔ GPU L4 (~\$0.52/giờ)
Cả 2 chế độ dùng chung 1 ổ đĩa cố định `hkh-agent-disk` (giữ nguyên 100% repo, Unity, Blender, `rclone`, cache):

```bash
# Chay trong Google Cloud Shell (hoac .\infra\cloud\client\vm_control.ps1 switch-gpu / switch-cpu):
./switch_vm_mode.sh gpu   # Bat NVIDIA L4 cho Unity -batchmode, Blender EEVEE, Playwright WebGL GPU
./switch_vm_mode.sh cpu   # Quay ve e2-standard-4 (~$0.05/gio) cho Swarm /teamwork, UnityPy, code
```

*(Hoặc dùng Terraform tại `infra/cloud/gcp/terraform/`: `terraform apply -var="project_id=<PROJECT_ID>" -var="vm_mode=cpu"` hoặc `vm_mode=gpu`.)*

Các lớp bảo vệ chi phí tích hợp sẵn:
- **Dual-Mode 1 ổ đĩa:** 90% thời gian chạy CPU Spot (~\$0.05/giờ) + chỉ bật GPU L4 khi cần → tổng chi phí thực tế chỉ **~\$35–\$55/tháng** (dư nhiều trong \$100 free).
- **`--network-tier=STANDARD`**: Miễn phí 200 GiB/tháng băng thông ra Internet, **0 tiền stream video**.
- **0 port công khai mở thêm**: Chỉ truy cập qua SSH / Antigravity Remote Control.
- **Instance Schedule**: Tự tắt cưỡng bức lúc **02:00 sáng giờ Việt Nam** mỗi ngày.

---

## Bước 3 — Bootstrap Headless trên VM (Chạy 1 lần duy nhất)

Từ Google Cloud Shell:

```bash
gcloud compute ssh hkh-agent-vm --zone=asia-southeast1-a
```

Bên trong VM Ubuntu:

```bash
git clone https://github.com/hnkm080596-svg/hiep-khach-hanh.git ~/repos/hiep-khach-hanh
cd ~/repos/hiep-khach-hanh/infra/cloud/gcp
chmod +x vm_bootstrap_ubuntu.sh idle_watchdog.sh
sudo ./vm_bootstrap_ubuntu.sh
sudo reboot
```

Sau khi VM khởi động lại (~40 giây), SSH lại và chạy 3 bước hoàn tất:

```bash
# 1. Kiem tra NVIDIA L4 + minimal Headless Xorg (:0) cho Unity Graphics.Blit & Blender EEVEE
nvidia-smi && DISPLAY=:0 glxinfo | grep -i nvidia

# 2. Gan 30 TB Google Drive vao /mnt/gdrive/HiepKhachHanh_Cloud
rclone config     # Tao remote ten 'gdrive' loai Google Drive
sudo systemctl enable --now gdrive-rclone.service

# 3. Keo public/assets tu 30 TB Drive vao repo tren SSD cua VM (khong dong vao Library/ hay .git)
bash ~/repos/hiep-khach-hanh/infra/cloud/sync/sync_assets_from_drive.sh pull-assets
```

### Cài Unity 6.3 LTS Headless & Kết nối Antigravity
1. **Cài Unity `6000.3.27f1` (6.3 LTS) Linux không cần màn hình** (khớp bản Unity đang dùng của dự án; lấy changeset trên trang Unity Download Archive):
   ```bash
   xvfb-run unityhub -- --headless install --version 6000.3.27f1 --changeset <CHANGESET> -m linux-server
   ```
2. **Kết nối Antigravity để Agent tự làm 100% (chọn 1 trong 2 hoặc dùng cả 2):**
   - **Từ Antigravity App (Windows Thin Client):** Bấm **Projects → `+` → SSH Host…** → nhập `hkh-agent-vm` (đã cấu hình trong `~/.ssh/config` bằng `gcloud compute config-ssh`). Toàn bộ Skills, Rules, Blender, Unity và Terminal sẽ chạy trực tiếp trên VM Singapore.
   - **Từ điện thoại / trình duyệt bất kỳ:** Cài Antigravity CLI trên VM và chạy `agy remote-control start --name hkh-agent-vm`, sau đó mở https://antigravity.google.com để giao việc mọi lúc mọi nơi.

---

## Bước 4 — Đẩy Tác vụ Nặng sang 2,000 CCU Google Colab

Mở 1 trong 3 notebook tại `infra/cloud/colab/` trên https://colab.research.google.com (bật **Background execution**):

| Notebook | Mục đích | Tự động ngắt CCU |
| :--- | :--- | :---: |
| `01_blender_cycles_optix_render.ipynb` | Render **Blender 5.2 Cycles/OptiX** từ hàng đợi `02_colab_jobs/inbox/` | `try ... finally` + `runtime.unassign()` |
| `02_blender_batch_fbx_bake.ipynb` | Xuất hàng loạt `.fbx`/`.glb` chuẩn Unity, Bake PBR/Lightmap & EEVEE headless | `try ... finally` + `runtime.unassign()` |
| `03_unity_mlagents_training.ipynb` | Huấn luyện **Unity ML-Agents** trên GPU, auto-backup `.onnx` mỗi 10 phút | `try ... finally` + `runtime.unassign()` |
| `04_flow_audio_mastering.ipynb` | Chuẩn hóa LUFS + nối vòng lặp mượt cho nhạc **Google Flow Music** (chạy CPU Colab ~0 CCU) | `try ... finally` + `runtime.unassign()` |

Agent trên GCE VM có thể tự đẩy job sang Colab bằng:
```bash
python3 ~/repos/hiep-khach-hanh/infra/cloud/colab/submit_job.py blender \
  --blend /mnt/gdrive/HiepKhachHanh_Cloud/01_art_source/hero_scene.blend \
  --task cycles_render --samples 128 --frame-start 1 --frame-end 1
```

---

## Bước 5 — Làm Nhạc Game Gốc bằng Google Flow Music (Chỉ dùng 25,000 Flow Credits/tháng)

Gói **Google AI Ultra 20x** tặng sẵn **25,000 Flow credits/tháng** (chạy mô hình nhạc **Lyria 3.5** + **AI Producer** trên web https://flowmusic.google / https://flow.google). Quy trình này **chỉ dùng Flow credits**, hoàn toàn không tiêu \$100/tháng credit GCP/Gemini API.

### Sáng tác trên Google Flow Music Studio (100% trình duyệt, 0% tải máy nhà)
1. Xem danh sách 10 prompt võ hiệp chuẩn & kiểm tra track nào đã có / còn thiếu:
   ```bash
   python3 infra/cloud/audio/process_flow_audio.py --list-prompts
   ```
   *(Nguồn prompt tại `infra/cloud/audio/wuxia_soundtrack_prompts.json` cho Thanh Phong Thôn, Lạc Dương, 5 môn phái, Chiến Đấu, Boss Tâm Ma và Đột Phá.)*
2. Mở https://flowmusic.google (hoặc https://flow.google) → dán prompt, tinh chỉnh cùng AI Producer → **Export `.wav`** (hoặc `.mp4` nếu tạo kèm Veo).
3. Thả file thô vào **Google Drive → `HiepKhachHanh_Cloud/01_art_source/audio/flow_raw/<bgm|ambient|combat|ui>/<track_id>.wav`**.

### Tự động Mastering, Nối Vòng Lặp Mượt & Cập nhật `audio-manifest.json`
- **Khi VM đang bật:** Chạy 1 lệnh trên VM (tự demux `.mp4`/`.wav`, chuẩn hóa **`-16 LUFS`** cho BGM / **`-20 LUFS`** cho Ambient / **`-12 LUFS`** cho SFX, nối crossfade vòng lặp 2 giây không tiếng tách, xuất `.ogg` nhẹ ~10x + `.wav` 48kHz, cập nhật `public/assets/audio/audio-manifest.json` và mirror lên 30 TB Drive):
  ```bash
  bash ~/repos/hiep-khach-hanh/infra/cloud/sync/sync_assets_from_drive.sh master-flow-audio
  ```
- **Khi VM đang tắt (\$0 GCP):** Mở notebook `infra/cloud/colab/04_flow_audio_mastering.ipynb` trên Google Colab để tự động master hàng loạt rồi gọi `runtime.unassign()`.

---

## Bước 6 — Thao tác Hàng ngày (Chi phí thực tế ~\$35–\$55/tháng trong \$100 free)

- **Code bình thường (không cần trích xuất 51 GB/Unity/Blender):** Để VM tắt → dùng **Antigravity Remote Agents** tại https://antigravity.google.com gắn GitHub Private (**\$0 GCP**).
- **Swarm `/teamwork`, `UnityPy`, dựng GLB, `npm run verify`:** Chạy VM ở **CPU mode (~\$0.05/giờ)** bằng `.\infra\cloud\client\vm_control.ps1 start` (hoặc `switch-cpu`).
- **Cần Unity `-batchmode` (`Graphics.Blit`), Blender EEVEE hoặc chụp lookbook WebGL GPU:** Chạy `.\infra\cloud\client\vm_control.ps1 switch-gpu` (hoặc `./switch_vm_mode.sh gpu` trong Cloud Shell) → làm xong chuyển lại `switch-cpu` hoặc để **Idle Watchdog tự tắt sau 15 phút**.
