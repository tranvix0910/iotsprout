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

Requirements: Node 24+, pnpm, uv, Docker.

```bash
pnpm install
pnpm dev                      # http://localhost:3000, circuit canvas at /playground
docker compose up --build     # compiler at http://localhost:8010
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
