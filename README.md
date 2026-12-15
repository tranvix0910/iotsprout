<p align="center"><img src="brand/icon.svg" width="96" alt="IoTSprout"></p>

# IoTSprout

Learn IoT step by step: wire a circuit, write the code, and run an Arduino simulation right in the browser.

## Repository layout

| Path                | Contents                                             |
| ------------------- | ---------------------------------------------------- |
| `apps/web`          | Website (Next.js 16, Tailwind 4)                     |
| `packages/sim-core` | In-browser simulation engine (avr8js)                |
| `services/compiler` | Arduino sketch compile API (FastAPI + arduino-cli)   |
| `services/mqtt`     | MQTT broker for IoT lessons (Aedes, TLS + WebSocket) |
| `brand`             | Icon and color palette                               |
| `docs`              | Architecture and the implementation plan             |

## Running locally

Requirements: Node 24+, pnpm, uv, Docker.

```bash
pnpm install
pnpm dev                      # http://localhost:3000
docker compose up --build     # compiler at http://localhost:8010
```

Checks to run before every commit (the pre-commit hook runs Prettier and Ruff on staged files):

```bash
pnpm format:check && pnpm check:licenses && pnpm lint && pnpm typecheck && pnpm test
(cd services/compiler && uv run ruff check . && uv run pytest -q)
```

`pnpm format` fixes formatting. Git hooks are installed by `pnpm install` (lefthook).

## License rules

Use only permissively licensed dependencies (MIT, Apache-2.0, BSD, ISC).
**Never copy code from AGPL or GPL projects**, and do not use one as a reference while writing code.
