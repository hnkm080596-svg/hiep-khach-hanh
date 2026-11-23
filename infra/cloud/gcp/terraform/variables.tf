variable "project_id" {
  type        = string
  description = "Google Cloud Project ID"
}

variable "region" {
  type        = string
  default     = "asia-southeast1"
  description = "GCP region (Singapore for low latency to Vietnam)"
}

variable "zone" {
  type        = string
  default     = "asia-southeast1-a"
  description = "GCP zone supporting NVIDIA L4"
}

variable "vm_name" {
  type        = string
  default     = "hkh-dev-l4"
  description = "Workstation VM instance name"
}

variable "machine_type" {
  type        = string
  default     = "g2-standard-4"
  description = "4 vCPU, 16 GB RAM, 1x NVIDIA L4 (24 GB VRAM)"
}

variable "disk_size_gb" {
  type        = number
  default     = 120
  description = "Balanced SSD boot/workspace disk size in GB"
}

variable "idle_timeout_minutes" {
  type        = number
  default     = 30
  description = "Idle watchdog auto-shutdown threshold in minutes"
}

variable "nightly_stop_cron_utc" {
  type        = string
  default     = "0 19 * * *"
  description = "Cron schedule in UTC for nightly hard-stop (19:00 UTC = 02:00 ICT)"
}

variable "access_mode" {
  type        = string
  default     = "tailscale"
  description = "Either 'tailscale' (recommended, zero open ports) or 'ip'"
}

variable "allowed_home_cidr" {
  type        = string
  default     = ""
  description = "Home CIDR allowed to reach Sunshine when access_mode == 'ip'"
}
