# esp32-sim

Runs ESP32, ESP32-S3 and ESP32-C3 firmware from the ESP32 compiler image
(`services/compiler/Dockerfile.esp32`) in Espressif's QEMU and streams pin and serial events to
the browser over a WebSocket. The protocol is documented at the top of `app/session.py`.

## License boundary

QEMU is GPL-2.0. The image downloads Espressif's official release binaries (pinned version and
SHA-256 in the `Dockerfile`) and runs them unmodified as a separate program. This service (MIT,
like the rest of the repo) talks to QEMU only through unix sockets and QMP; it never links,
patches or ships QEMU code. The source for the exact release is linked in the `Dockerfile`.

## Sandbox

Firmware is untrusted. Run the container the way CI and `docs/SETUP.md` do: an internal network
with no route out (reached through a socat gateway), `--read-only` with a `/tmp` tmpfs,
`--cap-drop ALL`, `no-new-privileges`, and `--pids-limit`, `--memory` and `--cpus` caps. Inside
it, each QEMU gets rlimits (3 GB address space, 8 MB file size, 128 open files, no core dumps,
a CPU-time limit) and `nice 10`, and QEMU starts with `-nic none`.

| Env var             | Default | Meaning                                              |
| ------------------- | ------- | ---------------------------------------------------- |
| `MAX_SESSIONS`      | 4       | Concurrent sessions; more get "busy" and are closed. |
| `SESSION_TIMEOUT_S` | 600     | Wall-clock limit per session.                        |
| `IDLE_TIMEOUT_S`    | 120     | A session with no message for this long is closed.   |
| `ALLOWED_ORIGINS`   | (any)   | Comma-separated origins allowed to open a session.   |

## GPIO

QEMU's ESP32 GPIO model does not report pin levels to the host, so the compiler links
`app/shims/iotsprout_sim.cpp` into every ESP32 sketch. It replaces `pinMode`, `digitalWrite`,
`digitalRead`, `attachInterrupt` and `analogRead*`, wraps `analogWrite`, `ledcWrite`, `tone`
and `noTone`, and reports them on UART1 (see `app/harness.py`). What it cannot see: direct
register writes, ESP-IDF GPIO and LEDC driver calls, and other peripherals (I2C, SPI, RMT).
WiFi and Bluetooth are not emulated.

## Lockstep with physics (T15.30): not supported

Sessions run free, not in step with a physics world, so there is no `Wire`/I2C in the shim.
The spike in `spike/` measured why: QMP pauses cannot stop at an exact simulated time, and the
GDB stub can but runs at about 0.5x real time for 1 ms steps. Numbers and the decision are in
`docs/TASKS.md` (T15.30). The spike only speaks QMP and the GDB remote protocol to the unmodified
QEMU binary, so the license boundary above still holds.

## Tests

`uv run pytest` runs the unit tests. With both images running (see `docs/SETUP.md`),
`ESP32_COMPILER_URL=... ESP32_SIM_URL=... uv run pytest -m integration` compiles the sketches in
`tests/sketches` with the real compiler and runs them in QEMU.
