# One DigitalOcean droplet running deploy/compose.yml, plus a managed PostgreSQL cluster
# (daily backups, point-in-time recovery). Why this target: docs/DEPLOY.md.
# Nothing here runs in CI. The owner applies it once: see docs/DEPLOY.md, "First setup".

terraform {
  required_version = ">= 1.6"
  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.111"
    }
  }
}

provider "digitalocean" {}

locals {
  name = "iotsprout"
  tags = ["iotsprout"]
}

resource "digitalocean_vpc" "main" {
  name   = "${local.name}-vpc"
  region = var.region
}

resource "digitalocean_ssh_key" "deploy" {
  name       = "${local.name}-deploy"
  public_key = var.deploy_ssh_public_key
}

resource "digitalocean_droplet" "app" {
  name       = "${local.name}-app"
  region     = var.region
  size       = var.droplet_size
  image      = "ubuntu-24-04-x64"
  vpc_uuid   = digitalocean_vpc.main.id
  ssh_keys   = [digitalocean_ssh_key.deploy.fingerprint]
  monitoring = true
  backups    = false # application state lives in the managed database
  tags       = local.tags
  user_data  = templatefile("${path.module}/cloud-init.yaml", { deploy_key = var.deploy_ssh_public_key })

  lifecycle {
    ignore_changes = [user_data] # cloud-init runs once; later changes go through the deploy workflow
  }
}

resource "digitalocean_reserved_ip" "app" {
  region     = var.region
  droplet_id = digitalocean_droplet.app.id
}

resource "digitalocean_firewall" "app" {
  name        = "${local.name}-app"
  droplet_ids = [digitalocean_droplet.app.id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.ssh_allowed_cidrs
  }
  dynamic "inbound_rule" {
    for_each = toset(["80", "443", "8883"])
    content {
      protocol         = "tcp"
      port_range       = inbound_rule.value
      source_addresses = ["0.0.0.0/0", "::/0"]
    }
  }
  inbound_rule {
    protocol         = "udp"
    port_range       = "443"
    source_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

resource "digitalocean_database_cluster" "pg" {
  name                 = "${local.name}-pg"
  engine               = "pg"
  version              = "17"
  size                 = var.db_size
  region               = var.region
  node_count           = var.db_nodes
  private_network_uuid = digitalocean_vpc.main.id
  tags                 = local.tags

  maintenance_window {
    day  = "sunday"
    hour = "03:00:00"
  }
}

resource "digitalocean_database_db" "app" {
  cluster_id = digitalocean_database_cluster.pg.id
  name       = "iotsprout"
}

resource "digitalocean_database_user" "app" {
  cluster_id = digitalocean_database_cluster.pg.id
  name       = "iotsprout"
}

# Only the droplet may connect to the database.
resource "digitalocean_database_firewall" "pg" {
  cluster_id = digitalocean_database_cluster.pg.id
  rule {
    type  = "droplet"
    value = digitalocean_droplet.app.id
  }
}

resource "digitalocean_project" "main" {
  name        = local.name
  purpose     = "Web Application"
  environment = "Production"
  resources = [
    digitalocean_droplet.app.urn,
    digitalocean_database_cluster.pg.urn,
    digitalocean_reserved_ip.app.urn,
  ]
}
