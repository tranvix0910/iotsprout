# Setup

How to run the services that need configuration. Each one reads env vars; `.env.example`
lists them all.

## MQTT broker

Used by the IoT lessons (Phase 11). Nothing else depends on it, so you can skip it until
you work on those.

1. Generate a secret: `openssl rand -hex 32`, and set it as `MQTT_AUTH_SECRET`. The web app
   must use the same secret to issue tokens.
2. Get a TLS certificate for the broker's host name. For local work, make a self-signed one
   (command in `services/mqtt/README.md`).
3. Build and run the image as shown in `services/mqtt/README.md`.

Details, including the token format clients use: [services/mqtt/README.md](../services/mqtt/README.md).
