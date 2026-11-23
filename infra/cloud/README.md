# Hướng dẫn Triển khai Hệ thống 100% Cloud (Zero Local Compute)

Bộ cấu hình dưới `infra/cloud/` thiết lập trọn gói môi trường phát triển Game **Unity 6.3 LTS + Blender 5.2 LTS + Web 2.5D (`HiepKhachHanh`)** trên gói **Google AI Ultra 20x**, hoàn toàn không ảnh hưởng mã nguồn game hay cổng QA (`npm run verify`).

---

## Bước 0 — Claim \$100/tháng Credit Google Cloud & Xin Quota GPU L4 (Làm trước tiên)

1. **Claim \$100/tháng Developer Credits từ gói Google AI Ultra 20x:**
   - Truy cập https://aistudio.google.com và đăng nhập bằng **đúng tài khoản Google cá nhân** đang đăng ký gói Google AI Ultra 20x.
   - Mở mục **Billing / Developer Program** (hoặc truy cập https://developers.google.com/program) → nhấn kích hoạt quyền lợi **\$100/tháng Google Cloud / GenAI credits** và tick tự động áp dụng các đợt hàng tháng.
   - Liên kết với một **Cloud Billing Account** (Google có thể yêu cầu thẻ xác thực hoặc nạp tối thiểu ~\$5 prepay; credit khuyến mãi sẽ được ưu tiên trừ trước).
   - **Kiểm tra quan trọng:** Mở https://console.cloud.google.com/billing → **Credits** để xác nhận số dư \$100 đã xuất hiện và kiểm tra danh mục dịch vụ áp dụng.
2. **Tạo GCP Project & Bật Cảnh báo Ngân sách (Budget Alert):**
   - Tạo 1 Project mới trên Google Cloud Console (ví dụ `hiep-khach-hanh-dev`) gắn Billing Account vừa kích hoạt.
   - Vào **Billing → Budgets & alerts → Create Budget**: đặt mức **\$100/tháng**, bật cảnh báo email tại **50% (\$50)**, **80% (\$80)**, **95% (\$95)**.
3. **Xin Quota GPU NVIDIA L4 tại Singapore (`asia-southeast1`):**
   - Vào **IAM & Admin → Quotas & System Limits** (https://console.cloud.google.com/iam-admin/quotas).
   - Lọc theo Service: `Compute Engine API`, tìm 3 mục sau và gửi **Edit Quotas** lên `1`:
     - `GPUS_ALL_REGIONS` (Global) → `1`
     - `PREEMPTIBLE_NVIDIA_L4_GPUS` tại region `asia-southeast1` → `1`
     - `NVIDIA_L4_GPUS` tại region `asia-southeast1` → `1` *(tùy chọn dự phòng)*
   - Thường được Google duyệt tự động trong vài phút đến vài giờ.

---

## Bước 1 — Đẩy Code lên GitHub Private & Đồng bộ 1 lần lên 30 TB Google Drive

### 1A. Đẩy mã nguồn gọn nhẹ (~13 MB) lên GitHub Private
Nhờ `.gitignore` đã tách riêng media nhị phân nặng (giữ lại toàn bộ code + manifest `.json`), repo cực nhẹ và clone trong vài giây trên Cloud:

```powershell
git add .
git commit -m "chore: initial cloud-ready commit"
gh repo create hiep-khach-hanh --private --source=. --remote=origin --push
```

### 1B. Upload 1 lần asset nặng sang 30 TB Google Drive
Cài `rclone` 1 lần trên máy Windows để chuyển dữ liệu an toàn, tự động nối tiếp nếu rớt mạng:

```powershell
winget install Rclone.Rclone
rclone config
# Chon: n (New remote) -> Name: gdrive -> Storage: drive (Google Drive) -> Enter mac dinh -> dang nhap Google Ultra
```

Chạy kiểm tra thử (`-DryRun`) rồi upload thật:

```powershell
.\infra\cloud\sync\upload_initial_drive.ps1 -DryRun
.\infra\cloud\sync\upload_initial_drive.ps1
# Tuy chon: them -IncludeRawWork de day luon 14.8 GB tools/wuxia-sprite-pipeline/work/
```

---

## Bước 2 — Khởi tạo Spot GPU VM Singapore từ Trình duyệt (Không cài gì trên máy Windows)

Mở **Google Cloud Shell** ngay trên trình duyệt tại https://shell.cloud.google.com:

```bash
git clone https://github.com/hnkm080596-svg/hiep-khach-hanh.git
cd hiep-khach-hanh/infra/cloud/gcp
cp cloud.env.example cloud.env
nano cloud.env   # Dien GCP_PROJECT_ID cua ban va luu (Ctrl+O, Enter, Ctrl+X)
chmod +x provision_vm.sh
./provision_vm.sh
```

*(Hoặc nếu thích Terraform, dùng thư mục `infra/cloud/gcp/terraform/`: `terraform init && terraform apply -var="project_id=<PROJECT_ID>"`.)*

Các lớp chống cháy \$100 đã tự động gắn sẵn:
- **Spot VM `g2-standard-4`** (1× NVIDIA L4 24 GB VRAM, Ubuntu 24.04 LTS — **\$0 phí bản quyền OS**).
- **`--network-tier=STANDARD`**: **Miễn phí 200 GiB/tháng** băng thông stream về Việt Nam.
- **Instance Schedule:** Tự động tắt cưỡng bức lúc **02:00 sáng giờ Việt Nam** mỗi ngày.
- **Zero Public Ports:** Mặc định không mở port Sunshine ra Internet (dùng Tailscale VPN mã hóa).

---

## Bước 3 — Cài Đặt Tự Động trên VM (Chạy 1 lần duy nhất)

Từ Google Cloud Shell, SSH vào VM và chạy bootstrap:

```bash
gcloud compute ssh hkh-dev-l4 --zone=asia-southeast1-a
```

Bên trong VM Ubuntu:

```bash
git clone https://github.com/hnkm080596-svg/hiep-khach-hanh.git ~/repos/hiep-khach-hanh
cd ~/repos/hiep-khach-hanh/infra/cloud/gcp
chmod +x vm_bootstrap_ubuntu.sh idle_watchdog.sh
sudo ./vm_bootstrap_ubuntu.sh
sudo reboot
```

Sau khi VM khởi động lại (~45 giây), SSH lại và hoàn tất 3 lệnh cuối:

```bash
# 1. Noi VM vao mang rieng Tailscale (cai app Tailscale tren Windows Thin Client cung tai khoan)
sudo tailscale up
tailscale ip -4   # Ghi lai IP Tailscale nay (dang 100.x.y.z)

# 2. Gan 30 TB Google Drive vao /mnt/gdrive/HiepKhachHanh_Cloud
rclone config     # Tao remote ten 'gdrive' loai Google Drive
sudo systemctl enable --now gdrive-rclone.service
ls /mnt/gdrive/HiepKhachHanh_Cloud

# 3. Dong bo public/assets tu 30 TB Drive vao repo tren SSD cua VM
bash ~/repos/hiep-khach-hanh/infra/cloud/sync/sync_assets_from_drive.sh pull-assets
```

### Kết nối Thin Client (Máy Windows ở nhà)
1. Cài **Tailscale** + **Moonlight** trên máy Windows (chỉ dùng để hiển thị màn hình, 0% tải nặng).
2. Mở trình duyệt tới `https://<TAILSCALE_IP>:47990` để tạo tài khoản Sunshine → **Configuration → Video**:
   - Chọn **NVENC** (AV1 hoặc HEVC).
   - Trên app **Moonlight**: chỉnh bitrate **6–10 Mbps (1080p @ 30–60fps)** để nằm gọn trong 200 GiB egress miễn phí/tháng!
3. Mở **Unity Hub** trên màn hình Moonlight → cài **Unity 6.3 LTS** (nhớ chọn module **Linux Dedicated Server Build Support** nếu dùng ML-Agents).
4. Trong **Antigravity App** trên Windows: bấm **Projects → `+` → SSH Host…** → nhập `<user>@<TAILSCALE_IP>` để AI chạy trực tiếp trên Cloud VM với đầy đủ MCP/Skills/Terminal!

---

## Bước 4 — Đẩy Tác vụ Nặng sang 2,000 CCU Google Colab

Mở 1 trong 3 notebook tại `infra/cloud/colab/` trực tiếp trên https://colab.research.google.com (bật **Runtime → Change runtime type → L4 / A100 / H100** và bật **Background execution**):

| Notebook | Mục đích | Tự động ngắt CCU |
| :--- | :--- | :---: |
| `01_blender_cycles_optix_render.ipynb` | Render **Blender 5.2 Cycles/OptiX** từ hàng đợi `02_colab_jobs/inbox/` | `try ... finally` + `runtime.unassign()` |
| `02_blender_batch_fbx_bake.ipynb` | Xuất hàng loạt `.fbx`/`.glb` chuẩn Unity, Bake PBR/Lightmap & EEVEE headless | `try ... finally` + `runtime.unassign()` |
| `03_unity_mlagents_training.ipynb` | Huấn luyện **Unity ML-Agents** trên GPU, auto-backup `.onnx` mỗi 10 phút | `try ... finally` + `runtime.unassign()` |

Gửi job từ GCE VM sang Colab bằng 1 lệnh:

```bash
python3 ~/repos/hiep-khach-hanh/infra/cloud/colab/submit_job.py blender \
  --blend /mnt/gdrive/HiepKhachHanh_Cloud/01_art_source/hero_scene.blend \
  --task cycles_render --samples 128 --frame-start 1 --frame-end 1

python3 ~/repos/hiep-khach-hanh/infra/cloud/colab/submit_job.py status
```

---

## Bước 5 — Thao tác Hàng ngày (Zero Local Compute)

- **Code bình thường (không cần Unity/Blender GUI):** Tắt hẳn VM GCP → dùng **Antigravity Remote Agents** tại https://antigravity.google.com gắn repo GitHub (**\$0 GCP**).
- **Cần mở Unity/Blender UI:** Chạy `.\infra\cloud\client\vm_control.ps1 start` (hoặc Start trên Cloud Shell) → kết nối Moonlight + Antigravity SSH → làm xong chạy `stop` (hoặc để **Idle Watchdog 30 phút** tự tắt VM).
