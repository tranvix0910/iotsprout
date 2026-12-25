<p align="center"><img src="brand/icon.svg" width="96" alt="IoTSprout logo"></p>

<h1 align="center">IoTSprout</h1>

<p align="center">
  Learn electronics, IoT and robotics in the browser: wire a circuit, write real Arduino code,<br>
  and watch the compiled firmware run on a simulated board.
</p>

<p align="center">
  <a href="https://github.com/tranvix0910/iotsprout/actions/workflows/ci.yml"><img src="https://github.com/tranvix0910/iotsprout/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#development">Development</a> ·
  <a href="#documentation">Documentation</a>
</p>

![A quadcopter flying through gates in the 3D sandbox, next to its telemetry and Arduino code](docs/images/robot-sandbox.webp)

IoTSprout is a learning platform for people who want to build with microcontrollers but do not
have the hardware on their desk. Sketches are compiled with the real Arduino toolchain, and the
resulting firmware runs on an emulated chip, so the code learners write is the code they can
flash to a real board later.

## Features

### Guided courses

28 courses with 124 lessons, from a first blinking LED to drone flight control. Each lesson opens
next to a working circuit and editor, with hints, checkpoints graded by running the learner's
firmware, and certificates.

![The traffic light lesson, with instructions, circuit and code side by side](docs/images/lesson.webp)

### Circuit playground

- **163 parts**, including sensors, displays, motors, logic chips, analog components and breadboards.
- **13 boards**: Arduino Uno, Nano, Mega 2560, Leonardo, Micro, Pro Mini and Nano RP2040 Connect;
  Raspberry Pi Pico and Pico W; ESP32, ESP32-S3 and ESP32-C3; and the ATtiny85-based Franzininho.
- Code editor with inline compile errors, serial monitor, plotter and circuit checks.
- 58 ready-to-run circuit examples, project import and export, and a 3D view of any circuit.

| LCD driven over I2C                                                           | The same canvas in 3D                                          |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![A 16×2 LCD showing text printed by the sketch](docs/images/playground.webp) | ![A Blink circuit rendered in 3D](docs/images/circuit-3d.webp) |

### Robotics in 3D

72 robot types, each with a starter project: cars, self-driving vehicles, legged robots, arms,
drones, aircraft, boats and underwater robots. The firmware drives the motors, and the sensors
read a 3D physics world. A robot builder, a world editor, telemetry, replay and competitions with
leaderboards are included.

| Robot dog walking with inverse kinematics                             | Robot simulator catalog                                              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ![A 12-servo robot dog in the 3D sandbox](docs/images/robot-dog.webp) | ![The list of robots ready to run](docs/images/robot-simulator.webp) |

### Connected devices

Sketches publish and subscribe over MQTT, and a dashboard shows and controls them. A real ESP32 can
join the same private topic space with its own credentials, which can be revoked at any time.

### Accounts and classrooms

Saved and shared projects, learner profiles, classes with assignments and submissions, and an admin
area with roles, moderation and an audit log. Signing in is optional: signed-out visitors can take
lessons and use the playground, with progress kept in their browser.

## Quick start

### Everything with Docker Compose

You need Docker with Compose. One command builds and starts the whole stack:

```bash
git clone https://github.com/tranvix0910/iotsprout.git
cd iotsprout
docker compose up -d --build
```

The first build takes a while because the ESP32 toolchain is large. Then open
<http://localhost:3000>.

| Service                       | Address                                          |
| ----------------------------- | ------------------------------------------------ |
| Website and playground        | <http://localhost:3000>                          |
| Sign-in emails (Mailpit)      | <http://localhost:8025>                          |
| Compiler (AVR, RP2040)        | <http://localhost:8010>                          |
| ESP32 compiler / simulator    | <http://localhost:8020> / `ws://localhost:8030`  |
| MQTT broker (WebSocket / TLS) | `ws://localhost:8080/mqtt` / `localhost:8883`    |
| PostgreSQL                    | `localhost:5432` (user and password `iotsprout`) |

**Signing in:** enter any email address, then open the link that arrives in Mailpit.

**Admin access:** put `ADMIN_EMAILS=you@example.com` in a `.env` file next to `docker-compose.yml`
and run the command again. Ports and secrets are changed the same way; see
[`.env.example`](.env.example).

**Updating:** after `git pull`, run `docker compose up -d --build` again. Database migrations are
applied when the site starts.

**Stopping:** `docker compose down`. Adding `-v` also deletes the database.

> [!WARNING]
> The secrets in `docker-compose.yml` are defaults for local use only. For a public server, use
> [`deploy/compose.yml`](deploy/compose.yml) and follow [docs/DEPLOY.md](docs/DEPLOY.md).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Website<br>lessons, canvas, editor"]
    Sim["Simulation worker<br>AVR and RP2040"]
    UI <--> Sim
  end
  UI --> Web["Next.js server<br>pages and API"]
  Web --> DB[("PostgreSQL")]
  Web --> Compiler["Compiler services<br>arduino-cli, no network access"]
  UI <--> ESP["ESP32 simulator<br>QEMU"]
  UI <--> MQTT["MQTT broker"]
  Board["Real ESP32"] <--> MQTT
  MQTT --> Web
```

1. The site sends the sketch to the compiler, which runs `arduino-cli` in a sandboxed container.
2. AVR and RP2040 firmware runs in a Web Worker in the learner's browser. ESP32 firmware runs in
   QEMU on the server and is streamed over a WebSocket.
3. Pin changes update the parts on the canvas or the robot in the physics world, and buttons and
   sensors feed values back to the chip.

| Area               | Technology                                                |
| ------------------ | --------------------------------------------------------- |
| Website            | Next.js 16, React 19, Tailwind CSS 4, Monaco Editor       |
| Simulation         | avr8js, rp2040js, QEMU (ESP32), `@wokwi/elements`         |
| 3D and physics     | three.js, React Three Fiber, Rapier                       |
| Accounts and data  | Auth.js, Drizzle ORM, PostgreSQL 17                       |
| Services           | FastAPI and arduino-cli (compiler), Aedes (MQTT)          |
| Tests and delivery | Vitest, Playwright, pytest, GitHub Actions, Docker, Caddy |

### Repository layout

| Path                 | Contents                                                      |
| -------------------- | ------------------------------------------------------------- |
| `apps/web`           | The website: pages, API routes, database schema, UI           |
| `packages/sim-core`  | Simulation engine and device models                           |
| `packages/circuit`   | Circuit model: parts, netlist, resolver, checks, checkpoints  |
| `packages/analog`    | Analog circuit solver                                         |
| `packages/robot`     | Robot model, mechanical parts and robot types                 |
| `packages/world`     | 3D physics world, robot sensors and force models              |
| `packages/grader`    | Runs firmware headlessly to grade checkpoints                 |
| `packages/content`   | Course format and validation                                  |
| `packages/migrate`   | Applies database migrations in production                     |
| `packages/config`    | Shared TypeScript and lint settings                           |
| `services/compiler`  | Sketch compile API, with separate AVR/RP2040 and ESP32 images |
| `services/esp32-sim` | ESP32 simulation over WebSocket                               |
| `services/mqtt`      | MQTT broker with per-user topics                              |
| `content`            | Courses, lessons and legal pages                              |
| `deploy`             | Production Compose file, Caddy, Terraform and scripts         |
| `docs`               | Project documentation                                         |

## Development

You need Node.js 24 or later, [pnpm](https://pnpm.io), Docker, and
[uv](https://docs.astral.sh/uv/) for the Python services.

```bash
pnpm install
docker compose up -d compiler-gateway postgres
```

Create `apps/web/.env.local`:

```bash
COMPILER_URL=http://127.0.0.1:8010
# Optional: accounts and saved projects
DATABASE_URL=postgres://iotsprout:iotsprout@127.0.0.1:5432/iotsprout
AUTH_SECRET=any-long-random-string
```

Then apply the migrations and start the site at <http://localhost:3000>:

```bash
DATABASE_URL=postgres://iotsprout:iotsprout@127.0.0.1:5432/iotsprout pnpm db:migrate
pnpm dev
```

Without sign-in providers configured, development sign-in links are printed in the server log.
[docs/SETUP.md](docs/SETUP.md) covers every service and setting.

### Checks

Run these before opening a pull request:

```bash
pnpm format:check && pnpm check:licenses && pnpm lint && pnpm typecheck && pnpm test
(cd services/compiler && uv run ruff check . && uv run pytest -q)
```

Browser tests start their own development server on port 3150 (`E2E_PORT` changes it):

```bash
pnpm --filter @iotsprout/web exec playwright install chromium   # once
pnpm --filter @iotsprout/web test:e2e
```

Tests that need the compiler or a database are skipped unless `COMPILER_URL` or `DATABASE_URL` is
set. CI runs all of them. `pnpm format` fixes formatting, and `pnpm install` sets up the Git hooks.

## Documentation

| Document                                  | Covers                                                     |
| ----------------------------------------- | ---------------------------------------------------------- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md)   | How the simulator, circuit model and services fit together |
| [SETUP.md](docs/SETUP.md)                 | Configuration of every service                             |
| [DEPLOY.md](docs/DEPLOY.md)               | Production hosting, releases and preview deployments       |
| [SECURITY.md](docs/SECURITY.md)           | Security review, sandboxing and limits                     |
| [LICENSING.md](docs/LICENSING.md)         | Licenses of the toolchain, libraries and firmware          |
| [ROBOTICS-PLAN.md](docs/ROBOTICS-PLAN.md) | Design of the robotics and 3D features                     |
| [STATUS.md](docs/STATUS.md)               | What is finished and what still needs the owner            |

## Project status

The platform runs end to end locally, but there is no public deployment yet. Known limits:

- Robots run on the AVR and RP2040 boards, not on the ESP32.
- Wi-Fi is not emulated. MQTT lessons use a simulated network module on AVR boards.
- On RP2040 boards, parts driven through PIO, such as NeoPixels, do not light up.

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/tranvix0910/iotsprout/issues).
Please open an issue before starting a larger change.

Dependencies must be permissively licensed (MIT, Apache-2.0, BSD or ISC). **Never copy code from
AGPL or GPL projects**, and do not use one as a reference while writing code.

## License

No license has been chosen yet, so all rights are reserved: the code is public to read, but not
licensed for reuse. Third-party components keep their own licenses, listed in the
[third-party notices](content/legal/third-party-notices.md).
