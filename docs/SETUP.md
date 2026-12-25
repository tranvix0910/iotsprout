# Setup

How to run the services that need configuration. Each one reads env vars; `.env.example`
lists them all.

The quickest way to run everything at once is `docker compose up -d --build` at the repo root
(README, "Everything with Docker Compose"): web, database, both compilers, the ESP32
simulator, the MQTT broker and a mail catcher, already wired together. The sections below
describe each service on its own, for development with `pnpm dev` or for production.

## Compiler

The playground's Run button sends the sketch to `apps/web`'s `/api/compile` route, which
forwards it to the compiler service at `COMPILER_URL`. Without it the editor and canvas
work, and Run reports that the compiler is not configured.

1. Build the image: `docker build -t iotsprout-compiler services/compiler`.
2. Run it in a sandbox with no outbound network, reached through a small gateway (the same
   setup as the `compiler-integration` CI job):

   ```sh
   docker network create --internal iotsprout-sandbox
   docker network create iotsprout-edge
   docker run -d --name iotsprout-compiler --network iotsprout-sandbox --network-alias compiler \
     --read-only --tmpfs /tmp:size=256m --cap-drop ALL --security-opt no-new-privileges:true \
     --pids-limit 128 --memory 1g --cpus 1 iotsprout-compiler
   docker run -d --name iotsprout-gateway --network iotsprout-edge -p 127.0.0.1:8010:8000 \
     --read-only --cap-drop ALL \
     alpine/socat:1.8.0.3 TCP-LISTEN:8000,fork,reuseaddr TCP:compiler:8000
   docker network connect iotsprout-sandbox iotsprout-gateway
   ```

   The compiler rate-limits real compiles per client (`RATE_LIMIT_PER_MIN`, 10 by default).
   All compiles arrive from the web app, which sends each visitor's address in
   `X-Forwarded-For` (the last entry of the address its own host proxy reported). Start the
   compiler with `-e TRUST_PROXY_HEADER=x-forwarded-for` so the limit is per visitor; this is
   safe only while the compiler is reachable from the web app alone, as in the sandbox above.
   Without it, all visitors share one limit.

3. Set `COMPILER_URL=http://127.0.0.1:8010` in `apps/web/.env.local` (or the environment
   of `pnpm dev`).

The compiler container reads these settings from its environment (`docker run -e NAME=value`,
`services/compiler/app/main.py`):

| Variable                  | Default                         | Meaning                                                                   |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `RATE_LIMIT_PER_MIN`      | `10`                            | Real compiles per client per minute (cache hits do not count).            |
| `TRUST_PROXY_HEADER`      | unset                           | `x-forwarded-for` to rate-limit per visitor (see above).                  |
| `MAX_CONCURRENT_COMPILES` | `2`                             | Compiles that run at once; the rest wait in a queue.                      |
| `QUEUE_TIMEOUT_S`         | `10`                            | How long a compile waits for a free slot before it is refused.            |
| `COMPILE_TIMEOUT_S`       | `30`                            | Time limit for one compile.                                               |
| `PICO_COMPILE_TIMEOUT_S`  | `90`                            | Time limit for RP2040 boards, whose first compile builds the core.        |
| `CACHE_ENTRIES`           | `500`                           | Compile results kept in memory, keyed by sketch and board.                |
| `ALLOWED_BOARDS`          | AVR, ATtiny85 and RP2040 boards | Space-separated FQBNs; the ESP32 image sets its own (`Dockerfile.esp32`). |
| `ARDUINO_CLI`             | `arduino-cli`                   | Path of the arduino-cli binary.                                           |

Tests that need the compiler skip themselves when `COMPILER_URL` is unset:

- `COMPILER_URL=http://127.0.0.1:8010 pnpm --filter @iotsprout/web test` compiles and runs
  the 8 starter examples.
- `COMPILER_URL=http://127.0.0.1:8010 pnpm --filter @iotsprout/web test:e2e` adds the
  playground run-loop browser tests.

## ESP32 boards (optional)

ESP32 boards need two more services: the ESP32 compiler (a separate image, about 770 MB, with
the arduino-esp32 core) and `services/esp32-sim`, which runs sketches in Espressif's QEMU.
Without `ESP32_COMPILER_URL` and `ESP32_SIM_URL` the board selector hides the ESP32 boards and
everything else works.

1. Build the images: `docker build -f services/compiler/Dockerfile.esp32 -t iotsprout-esp32-compiler services/compiler`
   and `docker build -t iotsprout-esp32-sim services/esp32-sim`.
2. Run both in the sandbox network from the compiler steps, each behind its own gateway (the
   ESP32 compiler needs an executable `/tmp`):

   ```sh
   docker run -d --name iotsprout-esp32-compiler --network iotsprout-sandbox \
     --network-alias esp32-compiler --read-only --tmpfs /tmp:size=1g,exec --cap-drop ALL \
     --security-opt no-new-privileges:true --pids-limit 256 --memory 2g --cpus 2 \
     iotsprout-esp32-compiler
   docker run -d --name iotsprout-esp32-sim --network iotsprout-sandbox --network-alias esp32-sim \
     --read-only --tmpfs /tmp:size=256m --cap-drop ALL --security-opt no-new-privileges:true \
     --pids-limit 256 --memory 2g --cpus 2 iotsprout-esp32-sim
   for gw in "8020 esp32-compiler" "8030 esp32-sim"; do
     set -- $gw
     docker run -d --name iotsprout-gw-$2 --network iotsprout-edge -p 127.0.0.1:$1:8000 \
       --read-only --cap-drop ALL \
       alpine/socat:1.8.0.3 TCP-LISTEN:8000,fork,reuseaddr TCP:$2:8000
     docker network connect iotsprout-sandbox iotsprout-gw-$2
   done
   ```

3. Set `ESP32_COMPILER_URL=http://127.0.0.1:8020` and `ESP32_SIM_URL=ws://127.0.0.1:8030`.
   The browser connects to `ESP32_SIM_URL` itself, so in production it must be the public
   `wss://` address of the service (behind a TLS proxy). Set `ALLOWED_ORIGINS` on the service to
   the site's origin so other sites cannot open sessions, and set the same random secret as
   `ESP32_SESSION_SECRET` on the web app and `SESSION_SECRET` on the service: `/api/esp32` then
   hands out a ticket that is good for 60 s, and the service refuses sessions without one
   (scripts that fake an `Origin` header included). Both unset: any client can open a session.

The service's limits are env vars: `MAX_SESSIONS` (4), `SESSION_TIMEOUT_S` (600, wall clock per
session), `IDLE_TIMEOUT_S` (120). See `services/esp32-sim/README.md`.

Tests: `ESP32_COMPILER_URL=http://127.0.0.1:8020 ESP32_SIM_URL=http://127.0.0.1:8030 uv run pytest -m integration`
in `services/esp32-sim` (run the sim with `-e SESSION_TIMEOUT_S=20` for the time-limit test),
and `e2e/boards.spec.ts` in `apps/web` with `ESP32_SIM_URL=ws://127.0.0.1:8030`.

## Accounts and saved projects

Sign-in (Auth.js) and saved projects need PostgreSQL. Without `DATABASE_URL` and
`AUTH_SECRET` the app still builds and runs: the sign-in page lists what is missing, the
playground keeps unsaved work in the browser, and Export/Import still work.

1. Start PostgreSQL, for example `docker compose up -d postgres` (port 5432,
   user/password/database `iotsprout`), or:

   ```sh
   docker run -d --name iotsprout-postgres -p 127.0.0.1:5432:5432 \
     -e POSTGRES_USER=iotsprout -e POSTGRES_PASSWORD=iotsprout -e POSTGRES_DB=iotsprout \
     postgres:17.11-alpine
   ```

2. In `apps/web/.env.local` set:

   ```sh
   DATABASE_URL=postgres://iotsprout:iotsprout@127.0.0.1:5432/iotsprout
   AUTH_SECRET=<output of: openssl rand -base64 33>
   ```

3. Create the tables: `DATABASE_URL=... pnpm db:migrate` (runs the SQL in
   `apps/web/drizzle/`). After changing `apps/web/src/db/schema.ts`, run
   `pnpm --filter @iotsprout/web db:generate` and commit the new migration.

4. Turn on one or more sign-in methods. Each one is off until its variables are set.

   - **Email link.** In development nothing else is needed: the link is printed in the
     `pnpm dev` log. Set `AUTH_EMAIL_OUTBOX=/tmp/iotsprout-outbox.jsonl` to also append each
     link to that file. In production set `EMAIL_SERVER` (an SMTP URL such as
     `smtp://user:pass@smtp.example.com:587`) and `EMAIL_FROM`; without `EMAIL_SERVER`,
     email sign-in is off in production. Links expire after 10 minutes, and one address can
     request 3 links per 10 minutes.
   - **GitHub.** On GitHub, open Settings → Developer settings → OAuth Apps → New OAuth App.
     Homepage URL: your site (`http://localhost:3000` locally). Authorization callback URL:
     `<site>/api/auth/callback/github`. Copy the client ID and a new client secret into
     `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`.
   - **Google.** In Google Cloud Console, open APIs & Services → Credentials → Create
     credentials → OAuth client ID (type "Web application"; set up the consent screen first if
     asked). Authorized redirect URI: `<site>/api/auth/callback/google`. Copy the client ID and
     secret into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

5. In production also set `AUTH_URL` to the public URL (for example
   `https://iotsprout.example`), so links and OAuth callbacks use it rather than the request's
   Host header.
   Leave `AUTH_URL` unset for local development. In particular, do not set it to
   `http://127.0.0.1:<port>`: Next.js turns 127.0.0.1 in the request URL into `localhost`, so
   the magic link's callback redirects to `localhost` while the session cookie was set for
   `127.0.0.1`, and you land signed out.

Sessions are stored in the `sessions` table; the browser gets only an httpOnly, SameSite=Lax
session cookie (Secure on HTTPS).

### Roles, admins and teachers

Every user has a role: `learner` (the default), `teacher` or `admin`. Set `ADMIN_EMAILS` to a
comma-separated list of addresses; those accounts are always admins (they cannot be demoted or
suspended in the app; remove them from the list instead). An admin opens `/admin/users`, finds
a user and changes their role with a reason. Every admin action (role change, suspension,
report decision) is written to the audit log at `/admin/audit`, which the app never edits.

- `/admin`: learning statistics (aggregates only). `/admin/users`: search, view a user's
  courses and projects, suspend or unsuspend. `/admin/reports`: the report queue (dismiss,
  unpublish, delete the project, suspend the owner).
- `/teach`: teachers (and admins) create classes. Each class has an 8-character join code and
  a `/join?code=...` link that work for 30 days; "New code" makes a fresh one, and an archived
  class takes no new members. A teacher sees only their own classes, their members' progress,
  checkpoint results, quiz scores and handed-in projects, and can download the results as CSV
  (cells that a spreadsheet would treat as a formula are prefixed with `'`).
- Learners join from `/classes` ("My classes") or the link, see their assignments and due dates there,
  start a project assignment (a copy of the starting project) and hand it in.
- Suspending a user ends their sessions at once, refuses new sign-ins, and hides their public
  projects and profile everywhere.

Admin and teacher pages and every `/api/admin/*`, `/api/classes/*`, `/api/assignments/*` and
`/api/submissions/*` route check the role on the server for each request. Signed-out visitors
are sent to sign-in; signed-in users without the role get 403.

### Profiles, settings and search

`/settings` holds the handle, display name, avatar (initials or the sign-in provider's
picture), profile visibility and email preferences (all off by default; nothing sends email
for them yet). The public profile at `/u/<handle>` is off until the learner turns it on; then
each section (completed courses with their certificates, public projects) can be hidden. A private, suspended or
missing profile answers 404. Settings also has "Export my data" (a JSON file with every row
about the user; OAuth tokens and session ids are left out) and "Delete my account", which
removes the user's rows from every table and keeps audit-log entries without the user.

Search (`/search`, and Ctrl+K or Cmd+K anywhere with the header) covers courses, lessons,
parts, starter examples and public projects of users who are not suspended.

Reports are limited to 5 per user per 10 minutes, class join attempts to 10 per user per
10 minutes, and class and account changes to 60 and 20 per user per minute. Like the other
limits, these live in the server's memory.

Project writes (save, rename, share, delete, fork) are limited to 30 per user per minute.
The limit lives in the server's memory, so with several server instances each counts
separately.

Lesson progress follows the same rule. Signed-in learners' finished steps are stored in the
`progress` table; without accounts (or signed out) they stay in the browser's localStorage,
and move into the account at the next sign-in. Progress updates are limited to 120 per user
per minute. Quiz scores are kept the same way; in the account the server scores the answers
itself and keeps the best result.

Course certificates need accounts: they are stored in the `certificates` table and issued
only when the account's saved progress covers every step of the course. Without
`DATABASE_URL` the course page asks learners to sign in, and `/certificates/<id>` finds
nothing. Anyone with a certificate's link can view it; ids are random UUIDs, so
certificates cannot be listed. Run `pnpm db:migrate` after upgrading (migration 0003 adds
the quiz columns and the certificates table).

Tests that need the database skip themselves when `DATABASE_URL` is unset:

- `DATABASE_URL=... pnpm --filter @iotsprout/web test` adds the project route tests,
  including the ones that prove a user cannot read, change or delete someone else's project.
- `DATABASE_URL=... AUTH_SECRET=test AUTH_EMAIL_OUTBOX=/tmp/outbox.jsonl pnpm --filter
@iotsprout/web test:e2e` adds the browser tests that sign in by email and save, share,
  fork, import and export projects, the lesson test that moves progress into an account,
  and the certificate test.
  With `ADMIN_EMAILS=e2e-admin1@example.com,e2e-admin2@example.com,e2e-admin3@example.com`
  as well, `e2e/platform.spec.ts` runs the report and moderation flow, statistics, a class
  with assignments, results and CSV, profiles, data export and account deletion. Restart the
  dev server between runs: each admin address may request 3 sign-in links per 10 minutes.

## Courses and lessons

Courses are read from `content/courses` (layout in `content/courses/README.md`) when the site
builds: `/courses`, each course page and each lesson page are prerendered. Every file is
validated by `packages/content`, so a broken lesson, project or course file fails
`pnpm build` with the file's path and the problem. Lesson Markdown is rendered without raw
HTML. Nothing needs configuring; the Run button in a lesson uses the same `COMPILER_URL` as
the playground.

## MQTT broker

Used by the IoT lessons (Phase 11). Nothing else depends on it, so you can skip it until
you work on those.

1. Generate a secret: `openssl rand -hex 32`, and set it as `MQTT_AUTH_SECRET`. The web app
   must use the same secret to issue tokens.
2. Get a TLS certificate for the broker's host name. For local work, make a self-signed one
   (command in `services/mqtt/README.md`).
3. Build and run the image as shown in `services/mqtt/README.md`, with `MQTT_CHECK_URL` set to
   the web app's `/api/mqtt/check` so revoked tokens are refused. Both compose files set it.

Details, including the token format clients use: [services/mqtt/README.md](../services/mqtt/README.md).

### Connecting the web app

The web app issues broker tokens to signed-in learners (`POST /api/mqtt/token`), so it needs
accounts (`DATABASE_URL`, `AUTH_SECRET`, a sign-in method) and these variables:

| Variable           | Meaning                                                                          |
| ------------------ | -------------------------------------------------------------------------------- |
| `MQTT_AUTH_SECRET` | The broker's secret, at least 32 characters                                      |
| `MQTT_WS_URL`      | Where browsers connect: `wss://<host>/mqtt` (`ws://127.0.0.1:8080/mqtt` locally) |
| `MQTT_TLS_HOST`    | Optional. Host real boards connect to; shown with their credentials              |
| `MQTT_TLS_PORT`    | Optional, default `8883`                                                         |

Without them, or for signed-out visitors, the playground's Network tab and the dashboard
still work: messages go through an in-page broker and never leave the browser. Browser tokens
last one hour; the board credentials on the dashboard last 30 days
and can be revoked there.

Run `pnpm db:migrate` after pulling: the dashboard layout is stored in the `dashboards` table,
and the board token version in `users`.

The browser test `apps/web/e2e/iot.spec.ts` runs a sketch and a dashboard through a real
broker when the variables above, the compiler and accounts are all set (the `iot-broker`
CI job does this).

## Site, analytics and error tracking

All optional; with none of these set the site works, sends nothing anywhere, and loads no
third-party script.

- `SITE_URL`: the public origin, used for canonical links, the sitemap, `robots.txt` and
  Open Graph images. Read at build time. Defaults to `AUTH_URL`, then
  `http://localhost:3000`.
- `DEPLOY_ENV=preview`: every page gets `noindex` and `robots.txt` disallows everything.
  The preview workflow sets it.
- **Plausible** (cookieless analytics): set `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` to the site's
  domain at build time, after adding the site in Plausible. For a self-hosted Plausible
  also set `NEXT_PUBLIC_PLAUSIBLE_SRC` to its script URL. The CSP allows that origin only
  when it is set.
- **Sentry**: `SENTRY_DSN` (runtime) reports server errors and compiler failures seen by
  `/api/compile` (the compiler has no network, so the web app reports for it);
  `NEXT_PUBLIC_SENTRY_DSN` (build time) reports browser errors. The SDK is loaded only
  when a DSN is set. Reports carry no cookies, headers, addresses, request bodies or sketch
  code.

Production deployment, previews and the security review: [DEPLOY.md](DEPLOY.md),
[SECURITY.md](SECURITY.md).
