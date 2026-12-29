# Security review (T9.7)

The checklist for launch, with the evidence for each item. "Verified" means it was run,
not only read: the commands are in CI or listed here. Reviewed on 2026-12-16 against the
images built from `track/launch`, run with `deploy/compose.yml` behind Caddy.

Report a vulnerability through a private GitHub security advisory on this repository.

## 1. Security headers and CSP

- [x] **Headers on every response** (`apps/web/src/features/site/security.ts`, applied in
      `next.config.ts`): `Content-Security-Policy`, `X-Content-Type-Options: nosniff`,
      `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
      `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy` (camera, microphone,
      geolocation, payment off), `Strict-Transport-Security` when `SITE_URL` is https and
      from Caddy in production. `X-Powered-By` is off.
      Evidence: `security.test.ts` (unit), `e2e/landing.spec.ts` "SEO files and security
      headers" (browser), and `curl -I` through Caddy returned all of them.
- [x] **CSP**: `default-src 'self'`; `object-src 'none'`; `base-uri 'self'`;
      `frame-ancestors 'none'`; `form-action` limited to self and the two OAuth providers;
      `connect-src` is self plus the Plausible, Sentry and MQTT WebSocket origins only when
      configured;
      `'unsafe-eval'` and `ws:` only in development.
      Evidence: the landing page (live simulator in a worker), the playground (Monaco,
      the part web components) and the legal pages load with **no console errors or CSP
      violations** in Chromium against the production image.
- [x] **Accepted trade-off: `script-src 'unsafe-inline'`.** Pages are prerendered (Cache
      Components / partial prerendering), and Next.js streams them with inline scripts. A
      nonce-based policy would make every page dynamic and lose the static shell that gives
      the landing page its Lighthouse score of 98. The risk is limited because no page
      renders untrusted HTML: lesson Markdown and legal pages are repo content rendered by
      `react-markdown` without raw HTML, project names and sketch code are rendered as
      text, and Monaco's DOMPurify is patched (section 7). Revisit if user-written HTML is
      ever rendered.
- [x] `style-src 'unsafe-inline'` is needed by Monaco and the part web components. Style
      injection cannot run script under this policy.

## 2. Authentication

- [x] Auth.js with **database sessions**: the browser holds only an opaque, `HttpOnly`,
      `SameSite=Lax` session cookie (`__Secure-` prefixed over https); there is no JWT to
      steal or replay after sign-out. Sessions last 30 days.
- [x] Providers turn on only when fully configured (`features/auth/providers.ts`); with
      nothing set, sign-in is off and says why. Tested in `providers.test.ts` and
      `e2e/accounts.spec.ts`.
- [x] Email magic links expire after 10 minutes and are single use (Auth.js
      verification tokens). One address can request 3 links per 10 minutes
      (`emailLimiter`), so the form cannot be used to send spam. In production without
      `EMAIL_SERVER` email sign-in is off instead of printing links to the log.
- [x] OAuth sign-ins need an address the provider verified: Google's `email_verified`,
      and for GitHub only an address `/user/emails` marks verified (Auth.js's default
      falls back to unverified ones). Otherwise someone could register another person's
      address on GitHub, sign in first, become admin through `ADMIN_EMAILS`, and receive
      that person's later email-link sign-ins. Tested in `verifiedEmail.test.ts`.
- [x] OAuth callbacks are checked by Auth.js (state, PKCE). `AUTH_URL` pins the public
      origin; `features/auth/origin.ts` is tested for forwarded hosts.
- [x] CSRF: Auth.js's own forms use its CSRF token. The JSON API routes require
      `Content-Type: application/json` (415 otherwise), which a cross-site HTML form
      cannot send without a CORS preflight, and no response carries
      `Access-Control-Allow-*` headers, so browsers refuse the preflight. The session
      cookie is `SameSite=Lax`, so it is not sent on cross-site `fetch` POSTs either.
      Evidence: `OPTIONS /api/projects` from `Origin: https://evil.example` returns no
      `Access-Control-*` header; `handlers.db.test.ts` covers the 415 for non-JSON bodies.

## 3. Access control (projects and progress)

- [x] Every project query filters by owner in SQL (`features/projects/repo.ts`: update and
      delete use `id AND owner_id`; reads use `owner_id = viewer OR is_public`).
- [x] Someone else's private project and a missing one both return 404, so ids cannot be
      probed. Ids are random UUIDs.
- [x] Shared (public) projects are read-only for others; forking copies into the viewer's
      own account.
      Evidence: `handlers.db.test.ts` "never lets another user, or a signed-out visitor,
      read, change or delete a private project" runs against a real PostgreSQL in CI
      (`database` job), plus `e2e/accounts.spec.ts` (save, share, fork in the browser).
- [x] Lesson progress is stored per user id from the session only; the body cannot name
      another user (`features/lessons/handlers.ts`, tested in the `database` job).
- [x] Request bodies are size-capped before parsing (projects 512 KB, sketches 64 KB) and
      validated with zod (`@iotsprout/circuit` schema). Evidence: a 200 KB sketch gets 413.
- [x] `/api/compile` also requires `Content-Type: application/json` (415 otherwise), and
      passes on only the compiler's rate-limit and busy messages; any other compiler error
      detail stays on the server (`editor.test.ts`).

## 4. Rate limits

| What                    | Limit                                             | Where                              |
| ----------------------- | ------------------------------------------------- | ---------------------------------- |
| Compiles (cache misses) | 10 per visitor per minute                         | compiler `RATE_LIMIT_PER_MIN`      |
| Compiles in parallel    | 2; others wait up to 10 s, then 503               | compiler `MAX_CONCURRENT_COMPILES` |
| Project writes          | 30 per user per minute                            | `features/projects/context.ts`     |
| Progress writes         | 120 per user per minute                           | `app/api/progress/route.ts`        |
| Sign-in emails          | 3 per address per 10 minutes                      | `auth.ts`                          |
| Project search lookups  | 60 per visitor per minute, then site results only | `app/api/search/route.ts`          |
| ESP32 sessions          | 4 at once, 10 min each, 2 min idle                | esp32-sim `MAX_SESSIONS`, timeouts |
| MQTT                    | per-user topic prefix, token expiry, revocation   | `services/mqtt`                    |

- [x] **The per-visitor compile limit cannot be dodged with a forged header.** Caddy is
      the edge and trusts no proxy, so it replaces any client `X-Forwarded-For`; the web
      app forwards only the last entry (`clientAddress`, unit-tested); the compiler trusts
      the header (`TRUST_PROXY_HEADER`) only because nothing but the web app can reach it.
      Evidence: with the limit set to 2, four compiles through Caddy, each with a
      different forged `X-Forwarded-For`, returned `200 200 429 429`.
- [x] Known limit: the web app's limiters are in memory, per process. With one web
      container that is exact; with several, each has its own count. Move them to
      PostgreSQL or Redis before running more than one web container.

## 5. Compiler sandbox

Sketches are untrusted C++ that runs in the compiler (preprocessor, `#include`, the build
itself). The container is the boundary.

- [x] **No outbound network**: internal Docker network; only the socat gateway joins both
      networks. Evidence: `socket.create_connection(('1.1.1.1', 443))` inside the running
      container fails with "Network is unreachable" (also asserted in CI,
      `compiler-integration`).
- [x] Read-only root filesystem, a 512 MB `/tmp` tmpfs as the only writable path, all
      capabilities dropped, `no-new-privileges`, non-root user (`compiler`, uid 1000),
      256 pids, 2 GB memory, 2 CPUs. Evidence: `docker inspect` on the production compose
      stack; writing to `/srv` fails with "Read-only file system".
- [x] Compile wall-clock timeout (30 s AVR, 90 s Pico) that kills arduino-cli's whole
      process group, so the gcc processes it started stop too; sketch size cap (64 KB), board
      allow-list, and a library allow-list installed at build time (`libraries.txt`); no
      library or core can be installed at run time because there is no network.
- [x] Each compile builds inside its own temporary directory, build cache included, which is
      removed afterwards; only finished board cores are shared, so `/tmp` does not fill up.
- [x] Python dependencies are installed from `uv.lock` with `--require-hashes`, the same
      versions pip-audit checked.
- [x] The web app is the only client: `COMPILER_URL` is server-side, the browser never
      sees it, and the compiler is not exposed by Caddy.

## 6. ESP32 simulator (QEMU) sandbox

- [x] Same container hardening as the compiler: internal network with a gateway, read-only
      root, `/tmp` tmpfs only, all capabilities dropped, `no-new-privileges`, non-root user
      (`sim`), 128 pids, 2 GB, 2 CPUs. Evidence: `docker inspect` and the unreachable
      network check above, on the running `esp32-sim` container.
- [x] QEMU (GPL-2.0) is Espressif's official prebuilt release, checksum-verified at build
      time, unmodified, run as a separate process over unix sockets.
- [x] Each QEMU process gets rlimits (address space 3 GB, file size, 128 open files, no
      core dumps, CPU seconds) (`app/qemu.py`); each session has a wall-clock and an idle
      limit; WebSocket messages are capped at 6 MB.
- [x] Only the site's own origin may open a session (`ALLOWED_ORIGINS=https://SITE_HOST`
      in the compose file). Evidence: an upgrade with `Origin: https://evil.example` gets 403.

## 7. Dependencies

- [x] `pnpm audit`: **no known vulnerabilities** (2026-12-16). Fixed in this review:
      `nodemailer` 8.0.11 to 10.6.7 (4 high, 11 moderate advisories; it was also pulled in
      by `@auth/core`, so it is pinned with a pnpm override), `dompurify` 3.4.17 to 3.5.1
      through Monaco (1 high, 1 moderate), and `esbuild` 0.18 to 0.25.12 under
      `drizzle-kit` (moderate, development server only). The overrides are in
      `pnpm-workspace.yaml`. `@auth/core` declares `nodemailer ^7 || ^8` as a peer; it
      calls only `createTransport` and `sendMail`, which are unchanged in 10, and the
      email sign-in tests pass.
- [x] `pip-audit` on the compiler and ESP32 lockfiles: **no known vulnerabilities**
      (`uv export --locked | pip-audit -r - --disable-pip`).
- [x] Licenses: `pnpm check:licenses` (CI) allows only permissive licenses;
      `pnpm check:notices` keeps the published third-party notices current.
- [ ] Ongoing: enable Dependabot alerts in the repository settings (owner; this review
      does not change settings).

## 8. Secrets

- [x] No secret is committed: `.env*` files are ignored except `.env.example`, and the
      Docker build context excludes them (`.dockerignore`).
- [x] Secrets are runtime-only. The web image receives only public values at build time
      (`SITE_URL`, Plausible, the browser Sentry DSN); `DATABASE_URL`, `AUTH_SECRET`,
      OAuth and SMTP credentials and `MQTT_AUTH_SECRET` come from `/opt/iotsprout/.env`
      (mode 600) on the server.
- [x] CI secrets live in GitHub environments (`production`, `preview`); the deploy key is
      used only by the deploy and preview jobs, host keys are pinned
      (`DEPLOY_KNOWN_HOSTS`, no trust on first use), and previews never run for forks.
- [x] Error reports (Sentry, opt-in) strip cookies, headers, query strings, request bodies
      and user data (`features/site/sentry.ts`, unit-tested); no sketch code is sent.
- [x] The database accepts connections only from the droplet (`digitalocean_database_firewall`)
      over the private network with TLS (`sslmode=require`).

## 9. Server

- [x] Key-only SSH, no root login, `fail2ban`, unattended security upgrades, Docker from
      Ubuntu's archive (`deploy/terraform/cloud-init.yaml`).
- [x] Cloud firewall: only 22, 80, 443 (TCP and UDP for HTTP/3) and 8883 (MQTT over TLS)
      are open. Every container runs read-only with all capabilities dropped; only Caddy
      gets `NET_BIND_SERVICE`.
- [ ] SSH is open to any address because GitHub-hosted runners have no fixed range.
      Restrict `ssh_allowed_cidrs` if releases move to a self-hosted runner.
