output "vm_name" {
  value = google_compute_instance.agent_vm.name
}

output "vm_zone" {
  value = google_compute_instance.agent_vm.zone
}

output "vm_external_ip" {
  value = try(google_compute_instance.agent_vm.network_interface[0].access_config[0].nat_ip, "")
}

output "ssh_command" {
  value = "gcloud compute ssh ${google_compute_instance.agent_vm.name} --zone=${google_compute_instance.agent_vm.zone}"
}
