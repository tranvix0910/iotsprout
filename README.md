<p align="center"><img src="brand/icon.svg" width="96" alt="IoTSprout"></p>

# IoTSprout

Learn IoT step by step: wire a circuit, write the code, and run an Arduino simulation right in the browser.

## Repository layout

| Path                 | Contents                                             |
| -------------------- | ---------------------------------------------------- |
| `apps/web`           | Website (Next.js 16, Tailwind 4)                     |
| `packages/sim-core`  | In-browser simulation engine (avr8js)                |
| `packages/circuit`   | Circuit model: parts, netlist, resolver, checks      |
| `services/compiler`  | Arduino sketch compile API (FastAPI + arduino-cli)   |
| `services/mqtt`      | MQTT broker for IoT lessons (Aedes, TLS + WebSocket) |
| `services/esp32-sim` | ESP32 simulation in Espressif QEMU (WebSocket API)   |
| `deploy`             | Production stack: compose, Caddy, Terraform, scripts |
| `brand`              | Icon and color palette                               |
| `docs`               | Architecture, plan, setup, deploy and security       |

## Running locally

### Everything with Docker Compose

Requirements: Docker with Compose. One command builds and starts every part:

```bash
docker compose up -d --build   # first build takes a while (the ESP32 toolchain is large)
```

| What                      | Where                                       |
| ------------------------- | ------------------------------------------- |
| Site and playground       | http://localhost:3000                       |
| Sign-in emails (Mailpit)  | http://localhost:8025                       |
| Compiler (AVR, RP2040)    | http://localhost:8010                       |
| ESP32 compiler / QEMU sim | http://localhost:8020 / ws://localhost:8030 |
| MQTT broker               | ws://localhost:8080/mqtt, TLS on 8883       |
| PostgreSQL                | localhost:5432 (iotsprout/iotsprout)        |

Sign in with any email address, then open the link from Mailpit. To become an admin, put
`ADMIN_EMAILS=you@example.com` in a `.env` file next to `docker-compose.yml` and run the
command again. Ports and secrets can be changed the same way (`.env.example`, "Docker
Compose"). `docker compose logs -f web` shows the site's log; `docker compose down` stops
everything (add `-v` to also delete the database). The secrets in `docker-compose.yml` are
local defaults; production uses `deploy/compose.yml` ([docs/DEPLOY.md](docs/DEPLOY.md)).

### For development

Requirements: Node 24+, pnpm, uv, Docker.

```bash
pnpm install
docker compose up -d compiler-gateway postgres   # compiler at :8010, database at :5432
pnpm dev                      # http://localhost:3000, circuit canvas at /playground
```

Checks to run before every commit (the pre-commit hook runs Prettier and Ruff on staged files):

```bash
pnpm format:check && pnpm check:licenses && pnpm lint && pnpm typecheck && pnpm test
(cd services/compiler && uv run ruff check . && uv run pytest -q)
```

Browser tests (Playwright) start their own dev server on port 3150 (`E2E_PORT` changes it):

```bash
pnpm --filter @iotsprout/web exec playwright install chromium   # once
pnpm --filter @iotsprout/web test:e2e
```

`pnpm format` fixes formatting. Git hooks are installed by `pnpm install` (lefthook).

Configuration: [docs/SETUP.md](docs/SETUP.md). Production and previews:
[docs/DEPLOY.md](docs/DEPLOY.md). Security review: [docs/SECURITY.md](docs/SECURITY.md).
What is done and what the owner still has to set up: [docs/STATUS.md](docs/STATUS.md).

## License rules

Use only permissively licensed dependencies (MIT, Apache-2.0, BSD, ISC).
**Never copy code from AGPL or GPL projects**, and do not use one as a reference while writing code.
