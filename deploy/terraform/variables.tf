variable "region" {
  description = "DigitalOcean region slug, e.g. fra1 or nyc3."
  type        = string
  default     = "fra1"
}

variable "droplet_size" {
  description = "4 vCPU / 8 GB fits the compiler (2 CPU, 2 GB), web, MQTT and two ESP32 sessions."
  type        = string
  default     = "s-4vcpu-8gb"
}

variable "db_size" {
  type    = string
  default = "db-s-1vcpu-1gb"
}

variable "db_nodes" {
  description = "1 for launch; 2 adds a standby that takes over automatically."
  type        = number
  default     = 1
}

variable "deploy_ssh_public_key" {
  description = "Public half of the key in the DEPLOY_SSH_KEY secret."
  type        = string
}

variable "ssh_allowed_cidrs" {
  description = "Who may reach SSH. GitHub-hosted runners use many addresses, so the default is open; key-only login is enforced by cloud-init."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}
