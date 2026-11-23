# Terraform IaC for HiepKhachHanh Zero-Local-Compute Workstation (GCP Singapore)
# Run directly in Google Cloud Shell: terraform init && terraform apply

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

resource "google_project_service" "compute" {
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

# Nightly hard-stop schedule at 02:00 ICT (19:00 UTC)
resource "google_compute_resource_policy" "nightly_stop" {
  name        = "hkh-nightly-stop-ict"
  region      = var.region
  description = "Force stop Spot GPU VM at 02:00 ICT daily to protect $100/mo Ultra credits"

  instance_schedule_policy {
    vm_stop_schedule {
      schedule = var.nightly_stop_cron_utc
    }
    time_zone = "UTC"
  }

  depends_on = [google_project_service.compute]
}

# Optional IP-restricted Sunshine firewall (only created when access_mode == "ip")
resource "google_compute_firewall" "sunshine_home" {
  count   = var.access_mode == "ip" && var.allowed_home_cidr != "" ? 1 : 0
  name    = "allow-sunshine-home"
  network = "default"

  allow {
    protocol = "tcp"
    ports    = ["47984", "47989", "47990", "48010"]
  }
  allow {
    protocol = "udp"
    ports    = ["47998-48000", "48002", "48010"]
  }

  source_ranges = [var.allowed_home_cidr]
  target_tags   = ["sunshine-host"]

  depends_on = [google_project_service.compute]
}

resource "google_compute_instance" "workstation" {
  name         = var.vm_name
  machine_type = var.machine_type
  zone         = var.zone
  tags         = var.access_mode == "ip" ? ["sunshine-host"] : ["tailscale-dev-vm"]

  boot_disk {
    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = var.disk_size_gb
      type  = "pd-balanced"
    }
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
    ignore_changes = [attached_disk]
  }

  depends_on = [google_project_service.compute]
}
