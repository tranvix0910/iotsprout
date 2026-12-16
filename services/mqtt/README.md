# MQTT broker

The broker learners' simulated sketches, dashboards and real boards connect to. Built on
[Aedes](https://github.com/moscajs/aedes) (MIT).

- MQTT over TLS on port 8883, MQTT over WebSocket on port 8080 at path `/mqtt`.
- Every client authenticates with a token. A user may publish and subscribe only under
  `u/<userId>/` (wildcards are fine inside it, e.g. `u/alice/#`).
- Plain TCP is off unless `MQTT_TCP_PORT` is set. Use it only for local development.

## Configuration

| Variable           | Required | Default   | Meaning                                              |
| ------------------ | -------- | --------- | ---------------------------------------------------- |
| `MQTT_AUTH_SECRET` | yes      |           | Shared HS256 secret, at least 32 characters          |
| `MQTT_TLS_CERT`    | yes      |           | PEM certificate chain, or a path to a PEM file       |
| `MQTT_TLS_KEY`     | yes      |           | PEM private key, or a path to a PEM file             |
| `MQTT_TLS_PORT`    |          | `8883`    | MQTT over TLS                                        |
| `MQTT_WS_PORT`     |          | `8080`    | MQTT over WebSocket (`/mqtt`); `/health` returns 200 |
| `MQTT_TCP_PORT`    |          | off       | Plain MQTT, no encryption                            |
| `MQTT_HOST`        |          | `0.0.0.0` | Interface to listen on                               |

The broker refuses to start without `MQTT_AUTH_SECRET`. The WebSocket listener has no TLS
of its own; in production put it behind the HTTPS proxy so browsers connect with `wss://`.

## Token format

A token is a JWT ([RFC 7519](https://www.rfc-editor.org/rfc/rfc7519)) signed with **HS256**
using `MQTT_AUTH_SECRET`:

```json
{ "alg": "HS256", "typ": "JWT" }
{ "sub": "<userId>", "exp": 1767225600 }
```

- `sub`: the user id. 1 to 64 characters from `A-Z a-z 0-9 _ -` (it becomes a topic level).
- `exp`: expiry in seconds since the epoch. Required. Keep it short (minutes to hours) and
  issue a new token when the client reconnects.
- Other claims are ignored.

Clients send the token as the MQTT **password**. The username is required by MQTT 3.1.1
when a password is present but its value is ignored; use `token`.

The web app issues tokens at `POST /api/mqtt/token` (`apps/web/src/features/iot/token.ts`):
one-hour tokens for the browser, and 30-day tokens for a real board with `?for=device`. It
signs them with the same code:

```ts
import { signToken } from "@iotsprout/mqtt";
const token = signToken({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }, secret);
```

The broker prefixes each client id with the user id (`<userId>/<clientId>`), so two users
may pick the same client id without taking over each other's connection or persistent
session.

Rejected connections get CONNACK return code 4 (bad username or password). A publish
outside the user's prefix closes the connection (MQTT 3.1.1 has no way to refuse a single
publish); a subscription outside it gets SUBACK return code `0x80`.

## Running

```bash
# From the repo root
docker build -f services/mqtt/Dockerfile -t iotsprout-mqtt .
docker run --read-only --cap-drop ALL -p 8883:8883 -p 8080:8080 \
  -e MQTT_AUTH_SECRET=... -e MQTT_TLS_CERT="$(cat cert.pem)" -e MQTT_TLS_KEY="$(cat key.pem)" \
  iotsprout-mqtt
```

Without Docker: `MQTT_AUTH_SECRET=... MQTT_TLS_CERT=cert.pem MQTT_TLS_KEY=key.pem pnpm --filter @iotsprout/mqtt start`.

For local testing, a self-signed certificate:

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=localhost \
  -addext subjectAltName=DNS:localhost,IP:127.0.0.1 -keyout key.pem -out cert.pem
```

## Tests

`pnpm --filter @iotsprout/mqtt test` starts the broker on random ports with a fresh
self-signed certificate (needs `openssl` on the PATH) and checks token validation, the ACL,
TLS and WebSocket. `src/sim.e2e.test.ts` runs a compiled IoTSproutMQTT sketch in the
simulator against the broker.

The broker keeps sessions and retained messages in memory, so they are lost on restart and
it runs as a single instance. Swap in a persistent Aedes backend before scaling out.
