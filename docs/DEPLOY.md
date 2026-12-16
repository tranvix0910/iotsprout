# Deploy

How IoTSprout runs in production, and what the owner has to do once to turn it on. Nothing
in the repo creates accounts or deploys by itself: the workflows skip every job until the
variables below are set.

## Target: one VM with Docker, plus managed PostgreSQL

| Piece            | Where                                                      | Defined in                           |
| ---------------- | ---------------------------------------------------------- | ------------------------------------ |
| Web app          | Container on the VM, behind Caddy                          | `apps/web/Dockerfile`                |
| Compiler         | Container on the VM, internal network only, socat gateway  | `services/compiler/Dockerfile`       |
| ESP32 simulator  | Same, optional (`esp32` profile)                           | `services/esp32-sim/Dockerfile`      |
| ESP32 compiler   | Same, optional (`esp32` profile)                           | `services/compiler/Dockerfile.esp32` |
| MQTT broker      | Container on the VM, optional (`mqtt` profile)             | `services/mqtt/Dockerfile`           |
| TLS and routing  | Caddy on the VM (automatic Let's Encrypt certificates)     | `deploy/Caddyfile`                   |
| PostgreSQL       | DigitalOcean Managed PostgreSQL 17, daily backups and PITR | `deploy/terraform/main.tf`           |
| VM, firewall, IP | DigitalOcean droplet (4 vCPU, 8 GB), reserved IP           | `deploy/terraform/`                  |
| Images           | GitHub Container Registry (`ghcr.io/<owner>/iotsprout/*`)  | `.github/workflows/deploy.yml`       |

Why this target and not the alternatives:

- **The compiler and the ESP32 simulator need a sandbox we control.** They run untrusted
  code. The protection is an internal Docker network with no route out, a read-only root,
  no capabilities, `no-new-privileges`, and pid, memory and CPU caps (see
  [SECURITY.md](SECURITY.md)). On a VM with Docker this is exactly what CI already tests
  (`compiler-integration`). Serverless and most PaaS platforms (Vercel, Render, Fly.io
  Machines) give no control over outbound network from a container, or need a paid
  private-network add-on to get it.
- **The ESP32 service runs QEMU** (GPL-2.0) as a separate, unmodified program in its own
  container. A plain container host keeps that boundary simple.
- **One deployable unit.** The web app, compiler and broker are released together from one
  commit with one compose file, so versions cannot drift.
- **The database is the one stateful piece**, so it is the one managed piece: backups,
  point-in-time recovery, patching and an optional standby are DigitalOcean's job. The VM
  holds no state other than Caddy's certificates, which it can fetch again.
- **Cost and size.** About USD 48/month for the droplet and 15 for the smallest database
  at launch (DigitalOcean list prices, December 2026). The compiler is the heaviest load:
  2 parallel compiles of 2 to 5 s each. Scale up by resizing the droplet; scale out by
  moving the compiler to a second droplet behind the same gateway pattern.

DigitalOcean was picked over AWS/GCP for the smaller setup (no IAM, NAT gateways or load
balancers to configure) and over Hetzner for its managed PostgreSQL. The compose file and
Caddyfile do not depend on DigitalOcean: any Linux VM with Docker and any PostgreSQL 17
works, and only `deploy/terraform` changes.

The original plan (T9.5) mentions compiler autoscaling. A single VM does not autoscale.
The compiler already queues and rejects load it cannot take (2 compiles at once, a 10 s
queue, then 503; 10 compiles per visitor per minute), and the cache answers repeated
sketches for free, so the first upgrade is a bigger droplet. Autoscaling is worth its
complexity only once one 8-vCPU machine is not enough.

## How a release works

`.github/workflows/deploy.yml`, on every push to `main` (and on demand):

1. **images**: builds the four images and pushes them to GHCR, tagged with the commit sha
   and `latest`. The web image gets the public settings (`SITE_URL`, Plausible, the
   browser Sentry DSN) as build arguments, because pages are prerendered.
2. **release**: copies `deploy/compose.yml`, `deploy/Caddyfile` and `deploy/release.sh`
   to `/opt/iotsprout` on the VM over SSH and runs `release.sh <sha>`, which:
   1. pulls the new images;
   2. **runs the database migrations** in a one-off container from the new web image
      (`node /app/migrate/migrate.mjs`, drizzle's migrator; already applied migrations are
      skipped, each one runs in a transaction). If they fail, the script stops and the old
      version keeps serving;
   3. replaces the containers (`docker compose up -d --wait`) and waits until every health
      check passes.

Migrations must stay backward compatible with the version that is still running for the
few seconds between steps 2 and 3 (add columns before using them; drop them one release
after the code stops using them).

Rolling back: run `sh /opt/iotsprout/release.sh <previous sha>` on the VM. The previous
sha is in GitHub's deployment history; the current one is in `/opt/iotsprout/.released`.

## Previews

`.github/workflows/preview.yml` gives every pull request from this repository its own
copy of the web app at `https://pr-<number>.<PREVIEW_DOMAIN>`:

- The web image is built with `DEPLOY_ENV=preview`, so every page says `noindex` and
  `robots.txt` disallows everything; Caddy adds `X-Robots-Tag: noindex` as well. Previews
  have no analytics.
- `deploy/preview.sh up <pr> <sha>` creates a database `preview_pr_<pr>` on the managed
  server, runs the migrations, and starts container `iotsprout-pr-<pr>` (512 MB, half a CPU)
  that shares the production compiler. Caddy routes `pr-<n>.` names to it and gets its
  certificate on first visit (on-demand TLS, allowed only for `pr-<digits>.` names).
- When the pull request closes, `preview.sh down <pr>` removes the container and the
  database.
- Pull requests from forks never get a preview: the workflow would run their code with the
  deploy key.

Sign-in on previews works with email links; GitHub and Google need each preview's URL
registered as a callback, so leave them off for previews.

## First setup (owner)

Everything here needs your accounts; nothing in the repo does it for you.

1. **DigitalOcean**: create an API token, then:

   ```sh
   cd deploy/terraform
   cp example.tfvars prod.tfvars   # set deploy_ssh_public_key (ssh-keygen -t ed25519)
   export DIGITALOCEAN_TOKEN=...
   terraform init && terraform apply -var-file=prod.tfvars
   terraform output ip
   terraform output -raw database_url
   ```

   Keep the state file safe (it holds the database password), for example in a
   DigitalOcean Spaces backend, or run Terraform from one machine only.

2. **DNS**: an `A` record for your site host (and `www`) pointing at `terraform output ip`.
   For previews, also a wildcard `A` record `*.<PREVIEW_DOMAIN>`.

3. **Server**: `ssh deploy@<ip>`, then create `/opt/iotsprout/.env` from
   `deploy/env.example` (`chmod 600`). Fill in `SITE_HOST`, `ACME_EMAIL`,
   `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -base64 33`), `AUTH_URL`, the sign-in
   providers ([SETUP.md](SETUP.md)), and optionally `SENTRY_DSN`. For MQTT put a
   certificate for the host in `/opt/iotsprout/mqtt-certs/{cert,key}.pem` and set
   `MQTT_AUTH_SECRET`, `MQTT_WS_URL=wss://<host>/mqtt`, `MQTT_TLS_HOST=<host>` and
   `COMPOSE_PROFILES=mqtt`. For ESP32 boards add `esp32` to `COMPOSE_PROFILES` and set
   `ESP32_COMPILER_URL=http://esp32-compiler-gateway:8000`, `ESP32_SIM_URL=wss://<host>/esp32`
   and `ESP32_SESSION_SECRET` (`openssl rand -hex 32`). For previews set `PREVIEW_DOMAIN`,
   `PREVIEW_DATABASE_ADMIN_URL` (`terraform output -raw database_admin_url`) and
   `PREVIEW_AUTH_SECRET`.

4. **GitHub** (Settings, Environments): create environments `production` and `preview`
   with these secrets:

   | Secret               | Value                                                          |
   | -------------------- | -------------------------------------------------------------- |
   | `DEPLOY_HOST`        | `terraform output ip`                                          |
   | `DEPLOY_SSH_KEY`     | the private key matching `deploy_ssh_public_key`               |
   | `DEPLOY_KNOWN_HOSTS` | `ssh-keyscan -H <ip>`, checked against the droplet console     |
   | `DEPLOY_USER`        | optional, default `deploy`                                     |
   | `GHCR_PULL_TOKEN`    | a read-only `read:packages` token, if the packages are private |

   Repository variables: `DEPLOY_ENABLED=true`, `SITE_URL` (`https://<host>`), and
   optionally `PLAUSIBLE_DOMAIN`, `PLAUSIBLE_SRC`, `SENTRY_DSN_BROWSER`, and
   `MQTT_WS_URL` if the broker's WebSocket is on another host than the site (the CSP is
   built with it; the default `wss://<host>/mqtt` through Caddy needs nothing); for previews
   `PREVIEW_ENABLED=true` and `PREVIEW_DOMAIN`. Add a required reviewer to `production`
   if releases should wait for approval.

5. Push to `main` or run the Deploy workflow by hand.

## Verified locally

The stack was run end to end on one machine with the images built from this branch:
`release.sh` against a local registry and PostgreSQL applied the migrations (twice, the
second a no-op), started every service and waited for their health checks; through Caddy
(with its internal CA instead of Let's Encrypt) the pages, `/api/compile` (a real compile
in the sandboxed compiler), `/esp32/health`, the MQTT WebSocket upgrade and a preview at
`pr-42.<domain>` answered, and `preview.sh down` removed the preview and its database.
CI's `deploy-config` job validates the compose file, Caddyfile, shell scripts and
Terraform on every pull request.
