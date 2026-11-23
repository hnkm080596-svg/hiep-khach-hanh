output "vm_name" {
  value = google_compute_instance.workstation.name
}

output "vm_zone" {
  value = google_compute_instance.workstation.zone
}

output "vm_external_ip" {
  value = try(google_compute_instance.workstation.network_interface[0].access_config[0].nat_ip, "")
}

output "ssh_command" {
  value = "gcloud compute ssh ${google_compute_instance.workstation.name} --zone=${google_compute_instance.workstation.zone}"
}
