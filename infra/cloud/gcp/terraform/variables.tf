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
  description = "GCP zone supporting both e2 and NVIDIA L4 g2"
}

variable "vm_name" {
  type        = string
  default     = "hkh-agent-vm"
  description = "Headless Agent-Only VM instance name"
}

variable "disk_name" {
  type        = string
  default     = "hkh-agent-disk"
  description = "Independent persistent boot disk name preserved across CPU <-> GPU switches"
}

variable "vm_mode" {
  type        = string
  default     = "cpu"
  description = "Active VM mode: 'cpu' (e2-standard-4, ~$0.05/hr) or 'gpu' (g2-standard-4 L4, ~$0.52/hr)"
}

variable "cpu_machine_type" {
  type        = string
  default     = "e2-standard-4"
  description = "4 vCPU, 16 GB RAM CPU-only Spot VM for Swarm, UnityPy, code, GLB packing"
}

variable "gpu_machine_type" {
  type        = string
  default     = "g2-standard-4"
  description = "4 vCPU, 16 GB RAM, 1x NVIDIA L4 (24 GB VRAM) for Unity Graphics.Blit, EEVEE, WebGL GPU"
}

variable "disk_size_gb" {
  type        = number
  default     = 120
  description = "Balanced SSD persistent disk size in GB"
}

variable "idle_timeout_minutes" {
  type        = number
  default     = 15
  description = "Idle watchdog auto-shutdown threshold in minutes"
}

variable "nightly_stop_cron_utc" {
  type        = string
  default     = "0 19 * * *"
  description = "Cron schedule in UTC for nightly hard-stop (19:00 UTC = 02:00 ICT)"
}
