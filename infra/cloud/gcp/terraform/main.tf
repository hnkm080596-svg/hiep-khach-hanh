# Terraform IaC for HiepKhachHanh Dual-Mode Headless Agent VM (GCP Singapore)
# Uses an independent persistent boot disk (auto_delete = false, prevent_destroy = true)
# and terraform_data replace trigger so switching vm_mode ("cpu" <-> "gpu") cleanly
# recreates the VM shell across SCSI (e2) and NVMe (g2) without touching disk data.

terraform {
  required_version = ">= 1.6.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = ">= 6.0.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
  zone    = var.zone
}

data "google_project" "current" {
  project_id = var.project_id
}

resource "google_project_service" "compute" {
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

# Grant Compute Engine system service agent permission to execute nightly Instance Schedule stops
resource "google_project_iam_member" "schedule_stop_perm" {
  project    = var.project_id
  role       = "roles/compute.instanceAdmin.v1"
  member     = "serviceAccount:service-${data.google_project.current.number}@compute-system.iam.gserviceaccount.com"
  depends_on = [google_project_service.compute]
}

# Nightly hard-stop schedule at 02:00 ICT (19:00 UTC)
resource "google_compute_resource_policy" "nightly_stop" {
  name        = "hkh-nightly-stop-ict"
  region      = var.region
  description = "Force stop Headless Spot VM at 02:00 ICT daily to protect $100/mo Ultra credits"

  instance_schedule_policy {
    vm_stop_schedule {
      schedule = var.nightly_stop_cron_utc
    }
    time_zone = "UTC"
  }

  depends_on = [google_project_service.compute, google_project_iam_member.schedule_stop_perm]
}

# Independent persistent boot disk surviving CPU <-> GPU shell recreation
resource "google_compute_disk" "agent_boot" {
  name  = var.disk_name
  zone  = var.zone
  type  = "pd-balanced"
  size  = var.disk_size_gb
  image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.compute]
}

# Forces clean VM shell replacement (instead of forbidden in-place e2 <-> g2 setMachineType)
resource "terraform_data" "vm_mode_trigger" {
  input = var.vm_mode
}

locals {
  selected_machine_type = var.vm_mode == "gpu" ? var.gpu_machine_type : var.cpu_machine_type
}

resource "google_compute_instance" "agent_vm" {
  name                      = var.vm_name
  machine_type              = local.selected_machine_type
  zone                      = var.zone
  tags                      = ["headless-agent-vm"]
  allow_stopping_for_update = true

  boot_disk {
    source      = google_compute_disk.agent_boot.self_link
    device_name = var.disk_name
    auto_delete = false
  }

  # Standard Network Tier provides 200 GiB/month free internet egress
  network_interface {
    network = "default"
    access_config {
      network_tier = "STANDARD"
    }
  }

  scheduling {
    preemptible                 = true
    automatic_restart           = false
    provisioning_model          = "SPOT"
    instance_termination_action = "STOP"
    on_host_maintenance         = "TERMINATE"
  }

  resource_policies = [google_compute_resource_policy.nightly_stop.id]

  metadata = {
    enable-oslogin       = "FALSE"
    idle-timeout-minutes = tostring(var.idle_timeout_minutes)
  }

  service_account {
    scopes = ["cloud-platform"]
  }

  lifecycle {
    ignore_changes       = [attached_disk]
    replace_triggered_by = [terraform_data.vm_mode_trigger]
  }

  depends_on = [google_project_service.compute]
}
