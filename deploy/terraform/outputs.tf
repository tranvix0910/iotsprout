output "ip" {
  description = "Point the DNS A record for SITE_HOST (and *.PREVIEW_DOMAIN) here; this is DEPLOY_HOST."
  value       = digitalocean_reserved_ip.app.ip_address
}

output "database_url" {
  description = "DATABASE_URL for /opt/iotsprout/.env (private network)."
  value       = "postgres://${digitalocean_database_user.app.name}:${digitalocean_database_user.app.password}@${digitalocean_database_cluster.pg.private_host}:${digitalocean_database_cluster.pg.port}/${digitalocean_database_db.app.name}?sslmode=require"
  sensitive   = true
}

output "database_admin_url" {
  description = "PREVIEW_DATABASE_ADMIN_URL: the admin user, which may create the per-preview databases."
  value       = digitalocean_database_cluster.pg.private_uri
  sensitive   = true
}
