# Project status

Snapshot of `integration/all-phases` on 2026-12-16. The full plan, with evidence for each task,
is in [TASKS.md](TASKS.md).

## Done

- **Phases 0–5, playground (M1):** monorepo, CI and license check; the compiler service
  (arduino-cli in Docker, cache, rate limits, library allow-list); the AVR engine with timers,
  ADC, PWM, USART, I2C and SPI in a Web Worker; the circuit model and resolver; the canvas
  (parts, wiring, undo, properties, touch and keyboard access); the code editor, run and stop,
  inline errors, serial monitor and plotter, and starter examples.
- **Phases 6–8, learning platform (M2):** database and ORM, saving projects, autosave, share and
  fork, import and export; course catalog, lesson player, progress, hints, quizzes, checkpoints
  with a headless grader, and certificates.
- **Phase 9, launch (M3), the parts that need no account:** landing page, the "Arduino Basics"
  course (10 lessons), SEO, Plausible and Sentry hooks, security review (`docs/SECURITY.md`),
  legal page drafts and generated third-party notices.
- **Phases 10–11, more hardware and IoT (M4):** LCD, OLED, DHT22, NeoPixel and HC-SR04 models;
  Pico, Nano and Mega boards; the simulated network bridge, device dashboard, real-hardware
  guide and the "IoT with MQTT" course.
- **Phase 12, platform extras:** roles, user management, moderation and audit log, learning
  statistics, classrooms and assignments, search, learner profiles, account settings with data
  export and deletion.
- **Phase 13, full catalog:** a part for every `@wokwi/elements` 1.9.2 component, device models
  in four batches, every board selectable in the playground, and ESP32 simulation in QEMU.
- **Phase 14:** digital logic parts and breadboards (T14.1); the analog solver and analog parts
  (T14.2).

## Partial, and why

| Task                                  | State                                                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T6.2 Authentication                   | Email magic links work and are tested. GitHub and Google sign-in are wired but untested against real OAuth apps, which only the owner can register.                                                                            |
| T9.5 Infrastructure                   | Dockerfiles, `deploy/compose.yml` and `deploy/terraform` are done and verified locally. Applying them needs a hosting account, DNS and the owner's review.                                                                     |
| T9.6 Deploy pipeline                  | `deploy.yml` and `preview.yml` are built and validated in CI, but skip every job until `DEPLOY_ENABLED` / `PREVIEW_ENABLED` and the environment secrets are set.                                                               |
| T11.1 MQTT broker                     | The Aedes broker with TLS and per-user topic tokens is built and tested; it waits for a person's review. A device token cannot be revoked before it expires (30 days).                                                         |
| T13.7 Device models in the playground | Most models have a browser test. ILI9341, DS1307, microSD, rotary encoder and dialer, sound, heart beat, MPU6050 and HX711 are covered only by firmware tests. Device models do not run on the RP2040 and ATtiny85 boards yet. |
| T14.3 Modules and sensors             | Batches 1 (e-paper, 4-pin OLED) and 2 (BMP280, photodiode, GPS, DS3231) are merged. Batch 3 (A4988, L293D, relay modules) is in PR #131.                                                                                       |

## Owner to-do list

These need the owner's accounts, money or decisions. Setup steps are in [SETUP.md](SETUP.md) and
[DEPLOY.md](DEPLOY.md).

**Accounts and secrets for the web app**

- [ ] Register a GitHub OAuth app and a Google OAuth client, set `AUTH_GITHUB_ID`,
      `AUTH_GITHUB_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, then confirm one sign-in
      with each (closes T6.2).
- [ ] `AUTH_SECRET` (a long random value) and `AUTH_URL` (the public site URL).
- [ ] `DATABASE_URL` for the production PostgreSQL.
- [ ] `EMAIL_SERVER` (SMTP URL) and `EMAIL_FROM` for magic-link emails.
- [ ] `COMPILER_URL` (and `ESP32_COMPILER_URL` for ESP32 boards); run the compiler with
      `TRUST_PROXY_HEADER=x-forwarded-for` so rate limits apply per visitor.
- [ ] `ADMIN_EMAILS`, the accounts that get the admin role.
- [ ] MQTT: `MQTT_AUTH_SECRET` (shared by the web app and the broker), `MQTT_WS_URL`,
      `MQTT_TLS_HOST`, and a TLS certificate for the broker. Review the broker (closes T11.1).
- [ ] ESP32: `ESP32_SIM_URL` (public WebSocket URL of `services/esp32-sim`) and
      `ESP32_SESSION_SECRET` (the service's `SESSION_SECRET`).

**Hosting**

- [ ] Choose and buy the domain, create the hosting account, run `terraform apply` and point DNS
      at it (T9.5).
- [ ] Set the deploy and preview secrets, then `DEPLOY_ENABLED` and `PREVIEW_ENABLED`, to turn on
      the T9.6 workflows. They stay off until then.
- [ ] Sentry (`SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`) and Plausible
      (`NEXT_PUBLIC_PLAUSIBLE_DOMAIN`) accounts. Both are optional; the site runs without them.

**Decisions**

- [ ] Choose a LICENSE for the repository. There is none today, so nobody may reuse the code
      ([LICENSING.md](LICENSING.md)).
- [ ] Decide what to do with the LiquidCrystal I2C library, which publishes no license: replace
      it, ask the author, or keep it and accept the risk ([LICENSING.md](LICENSING.md),
      "LiquidCrystal I2C has no license").
- [ ] Have a lawyer review `content/legal/privacy.md` and `content/legal/terms.md`, and fill in
      the placeholders in square brackets ([OWNER NAME], [COUNTRY], [DATE]).
- [ ] Enable Dependabot alerts in the repository settings ([SECURITY.md](SECURITY.md)).
- [ ] GitHub project board: run `gh auth refresh -s project` so a project board can be created
      and the issues added to it.
