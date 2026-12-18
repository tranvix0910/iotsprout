"""Runs compiled firmware in the real esp32-sim container. Skipped unless both URLs are set:

ESP32_COMPILER_URL=http://127.0.0.1:8050 ESP32_SIM_URL=http://127.0.0.1:8060 \\
  uv run pytest -m integration

The sim container should run with SESSION_TIMEOUT_S of at most 20 so the limit test is quick.
"""

import asyncio
import base64
import json
import os
import time
from functools import cache
from pathlib import Path

import httpx
import pytest
import websockets

COMPILER = os.environ.get("ESP32_COMPILER_URL")
SIM = os.environ.get("ESP32_SIM_URL")
SKETCHES = Path(__file__).parent / "sketches"
ESP32 = "esp32:esp32:esp32"

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not (COMPILER and SIM), reason="ESP32_COMPILER_URL / ESP32_SIM_URL not set"),
]


@cache
def flash(sketch: str, board: str = ESP32) -> str:
    code = (SKETCHES / f"{sketch}.ino").read_text()
    r = httpx.post(f"{COMPILER}/compile", json={"code": code, "board": board}, timeout=300)
    r.raise_for_status()
    body = r.json()
    assert body["ok"], body["log"]
    return body["flash"]


@pytest.fixture(scope="module", autouse=True)
def compiled_first():
    """Compiles every sketch before any session opens. A cold compile in a fresh compiler
    container (building the core) takes longer than the sim's session limit, and a session's
    wall clock starts when it opens, so compiling inside a session could end it early."""
    for sketch in ("blink", "inputs", "serial_echo", "tone"):
        flash(sketch)
    for board in ("esp32:esp32:esp32s3", "esp32:esp32:esp32c3"):
        flash("serial_echo", board)
        flash("blink_builtin", board)


def ws_url() -> str:
    return SIM.replace("http", "ws", 1) + "/session"


class Sim:
    def __init__(self, ws) -> None:
        self.ws = ws
        self.serial = ""
        self.pins: list[dict] = []
        self.events: list[dict] = []

    async def send(self, **msg) -> None:
        await self.ws.send(json.dumps(msg))

    async def pump(self, until, timeout: float = 20) -> None:
        """Reads messages until until(self) is true."""
        async with asyncio.timeout(timeout):
            while not until(self):
                msg = json.loads(await self.ws.recv())
                self.events.append(msg)
                if msg["type"] == "serial":
                    self.serial += msg["text"]
                elif msg["type"] == "pins":
                    self.pins += msg["changes"]

    def of(self, kind: str) -> list[dict]:
        return [e for e in self.events if e["type"] == kind]

    async def load(self, sketch: str, board: str = ESP32) -> None:
        errors = len(self.of("error"))
        await self.send(type="load", board=board, flash=flash(sketch, board))
        await self.pump(lambda s: s.of("loaded") or len(s.of("error")) > errors)
        assert len(self.of("error")) == errors, self.of("error")


async def session() -> Sim:
    return Sim(await websockets.connect(ws_url(), max_size=None))


def run(coro):
    return asyncio.run(coro)


def test_blink_toggles_gpio2_every_500ms():
    async def go():
        sim = await session()
        await sim.load("blink")
        await sim.pump(lambda s: len([p for p in s.pins if p["pin"] == "GPIO2"]) >= 6)
        await sim.ws.close()
        levels = [p for p in sim.pins if p["pin"] == "GPIO2"]
        # pinMode reports the initial LOW, then the loop alternates
        assert [p["high"] for p in levels[:6]] == [False, True, False, True, False, True]
        gaps = [b["ms"] - a["ms"] for a, b in zip(levels[1:], levels[2:])]  # noqa: RUF007 (skips the initial LOW)
        assert all(495 <= g <= 520 for g in gaps), gaps

    run(go())


def test_serial_out_and_in():
    async def go():
        sim = await session()
        await sim.load("serial_echo")
        await sim.pump(lambda s: "ready" in s.serial)
        await sim.send(type="serialIn", text="hello esp32\n")
        await sim.pump(lambda s: "echo: hello esp32" in s.serial)
        await sim.ws.close()

    run(go())


@pytest.mark.parametrize("board", ["esp32:esp32:esp32s3", "esp32:esp32:esp32c3"])
def test_other_boards_run_serial(board):
    async def go():
        sim = await session()
        await sim.load("serial_echo", board)
        await sim.pump(lambda s: "ready" in s.serial)
        await sim.ws.close()

    run(go())


@pytest.mark.parametrize(
    ("board", "gpio"), [("esp32:esp32:esp32s3", 48), ("esp32:esp32:esp32c3", 8)]
)
def test_led_builtin_is_the_rgb_led_gpio(board, gpio):
    async def go():
        sim = await session()
        await sim.load("blink_builtin", board)
        await sim.pump(lambda s: len(s.pins) >= 4)
        await sim.ws.close()
        assert {p["pin"] for p in sim.pins} == {f"GPIO{gpio}"}
        assert [p["high"] for p in sim.pins[:4]] == [False, True, False, True]

    run(go())


def test_button_interrupt_and_potentiometer():
    async def go():
        sim = await session()
        # inputs set before load are given to the firmware before setup() runs
        await sim.load("inputs")
        await sim.pump(lambda s: "boot button=1" in s.serial)
        await sim.send(type="setAnalog", pin="GPIO34", volts=1.65)
        await sim.pump(lambda s: "pot=2047 mv=1650" in s.serial)
        # analogWrite(5, 2047 / 16) at the default 8-bit resolution
        await sim.pump(lambda s: any(e["duty"] == 127 / 255 for e in s.of("pwm")))
        await sim.send(type="setPin", pin="GPIO4", high=False)  # press
        await sim.pump(lambda s: "button=0 presses=1" in s.serial)
        # Interrupts are polled every 1 ms of simulated time, so a pulse shorter than that can
        # be missed. Real presses last far longer; wait for the release to be seen.
        await sim.send(type="setPin", pin="GPIO4", high=True)
        await sim.pump(
            lambda s: (
                s.serial.rstrip().endswith("presses=1 pot=2047 mv=1650")
                and "button=1 presses=1" in s.serial
            )
        )
        await sim.send(type="setPin", pin="GPIO4", high=False)
        await sim.pump(lambda s: "presses=2" in s.serial)
        await sim.ws.close()

    run(go())


def test_reset_keeps_inputs_held_by_the_browser():
    async def go():
        sim = await session()
        await sim.load("inputs")
        await sim.pump(lambda s: "boot button=1" in s.serial)
        await sim.send(type="setPin", pin="GPIO4", high=False)
        await sim.send(type="reset")
        await sim.pump(lambda s: "boot button=0" in s.serial)
        await sim.ws.close()

    run(go())


def test_tone_and_notone():
    async def go():
        sim = await session()
        await sim.load("tone")
        await sim.pump(lambda s: len(s.of("tone")) >= 2)
        await sim.ws.close()
        on, off = sim.of("tone")[:2]
        assert (on["pin"], on["freqHz"], off["freqHz"]) == ("GPIO18", 440, 0)
        assert 295 <= off["ms"] - on["ms"] <= 320

    run(go())


def test_pause_resume_and_status():
    async def go():
        sim = await session()
        await sim.load("blink")
        await sim.pump(lambda s: len(s.pins) >= 3)
        await sim.send(type="pause")
        await sim.pump(lambda s: any(not e["running"] for e in s.of("status")))
        n = len(sim.pins)
        await asyncio.sleep(1.5)
        await sim.send(type="status")
        await sim.pump(lambda s: len(s.of("status")) >= 2)
        assert len(sim.pins) <= n + 1  # at most one batch in flight
        await sim.send(type="resume")
        await sim.pump(lambda s: len(s.pins) >= n + 3)
        await sim.pump(lambda s: any(e["running"] and e["speed"] > 0 for e in s.of("status")))
        await sim.ws.close()

    run(go())


def test_bad_messages_get_errors_not_disconnects():
    async def go():
        sim = await session()
        await sim.send(type="setPin", pin="GPIO2", high=True)
        await sim.pump(lambda s: s.of("error"))
        assert "No program loaded" in sim.of("error")[0]["message"]
        await sim.send(type="load", board="arduino:avr:uno", flash="")
        await sim.pump(lambda s: len(s.of("error")) >= 2)
        # an image built for the S3 (bootloader at 0) does not boot an ESP32 (expects 0x1000)
        await sim.send(type="load", board=ESP32, flash=flash("serial_echo", "esp32:esp32:esp32s3"))
        await sim.pump(lambda s: len(s.of("error")) >= 3)
        await sim.ws.send("not json")
        await sim.pump(lambda s: len(s.of("error")) >= 4)
        await sim.load("blink")
        await sim.send(type="setPin", pin="GPIO99", high=True)
        await sim.pump(lambda s: any("Unknown pin" in e["message"] for e in s.of("error")))
        await sim.ws.close()

    run(go())


def test_oversized_message_closes_socket():
    async def go():
        sim = await session()
        await sim.ws.send("x" * (7 * 1024 * 1024))
        with pytest.raises(websockets.ConnectionClosed):
            await sim.pump(lambda s: False, timeout=10)

    run(go())


def test_garbage_firmware_is_contained():
    """Random bytes behind a valid image magic: QEMU may crash or spin; the service survives."""

    async def go():
        junk = b"\xff" * 0x1000 + b"\xe9" + os.urandom(64 * 1024)
        sim = await session()
        await sim.send(type="load", board=ESP32, flash=base64.b64encode(junk).decode())
        await sim.pump(lambda s: s.of("loaded") or s.of("error"))
        await asyncio.sleep(2)
        await sim.ws.close()

    run(go())
    assert httpx.get(f"{SIM}/health").json()["status"] == "ok"


def wait_for_idle() -> None:
    """Sessions from earlier tests finish closing in the background."""
    for _ in range(50):
        if httpx.get(f"{SIM}/health").json()["sessions"] == 0:
            return
        time.sleep(0.1)
    raise AssertionError("sessions still open")


def test_max_sessions():
    wait_for_idle()

    async def go():
        limit = httpx.get(f"{SIM}/health").json()["maxSessions"]  # noqa: ASYNC210 (one call, test setup)
        sims = [await session() for _ in range(limit)]
        for sim in sims:
            await sim.send(type="status")  # make sure each was accepted before the next one
        extra = await session()
        await extra.pump(lambda s: s.of("error"))
        assert "busy" in extra.of("error")[0]["message"]
        for sim in sims:
            await sim.ws.close()
        # a slot frees up once a session ends
        await asyncio.to_thread(wait_for_idle)
        again = await session()
        await again.load("blink")
        await again.ws.close()

    run(go())


def test_session_wall_clock_limit():
    limit = httpx.get(f"{SIM}/health").json()["sessionTimeoutS"]
    if limit > 20:
        pytest.skip(f"SESSION_TIMEOUT_S is {limit}; run the container with 20 or less")

    async def go():
        sim = await session()
        await sim.load("blink")
        t0 = time.monotonic()
        await sim.pump(lambda s: s.of("ended"), timeout=limit + 10)
        assert "limit" in sim.of("ended")[0]["reason"]
        assert time.monotonic() - t0 <= limit + 2

    run(go())
    assert httpx.get(f"{SIM}/health").json()["sessions"] == 0


def test_dropped_connection_frees_the_slot():
    async def go():
        sim = await session()
        await sim.load("blink")
        await sim.pump(lambda s: len(s.pins) >= 2)
        sim.ws.transport.abort()  # no close frame, as when a laptop sleeps

    run(go())
    wait_for_idle()
