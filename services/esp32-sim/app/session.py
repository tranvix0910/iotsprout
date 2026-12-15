"""One browser session: a WebSocket on one side, one QEMU on the other.

Messages are JSON text frames.
  browser -> service  {"type": "load", "board": "esp32:esp32:esp32", "flash": "<base64>"}
                      {"type": "pause"} | {"type": "resume"} | {"type": "reset"}
                      {"type": "setPin", "pin": "GPIO4", "high": true}
                      {"type": "releasePin", "pin": "GPIO4"}
                      {"type": "setAnalog", "pin": "GPIO34", "volts": 1.65}
                      {"type": "serialIn", "text": "hello\\n"}
                      {"type": "status"}  (asks for a status reply; also keeps the session alive)
  service -> browser  {"type": "loaded"}
                      {"type": "error", "message": "..."}
                      {"type": "serial", "text": "..."}
                      {"type": "pins", "changes": [{"pin": "GPIO2", "high": true, "ms": 1000}]}
                      {"type": "pwm", "pin": "GPIO5", "duty": 0.5, "freqHz": 1000, "ms": 12}
                      {"type": "tone", "pin": "GPIO18", "freqHz": 440, "durationMs": 0, "ms": 9}
                      {"type": "status", "running": true, "simulatedMs": 5000, "speed": 0.98}
                      {"type": "ended", "reason": "..."}
Pin and serial output is batched every BATCH_S seconds.
"""

import asyncio
import base64
import binascii
import codecs
import re
import time
from typing import Any

from fastapi import WebSocket

from app.harness import SYNC_DONE, analog_line, input_line, parse_line
from app.qemu import BOARDS, BadImage, Board, Qemu, flash_image

BATCH_S = 0.03
MAX_SERIAL_BACKLOG = 64 * 1024  # bytes of serial output held for one batch; the rest is dropped
MAX_SERIAL_IN = 1024
_PIN = re.compile(r"^GPIO(\d{1,2})$")


class SessionError(Exception):
    pass


def gpio_of(board: Board, pin: Any) -> int:
    m = _PIN.match(pin) if isinstance(pin, str) else None
    if not m or int(m[1]) >= board.gpio_count:
        raise SessionError(f"Unknown pin: {pin}")
    return int(m[1])


class Session:
    def __init__(self, ws: WebSocket, cpu_s: int) -> None:
        self.ws = ws
        self.cpu_s = cpu_s
        self.board: Board | None = None
        self.flash = b""
        self.qemu: Qemu | None = None
        self.tasks: list[asyncio.Task[None]] = []
        self.inputs: dict[int, int | None] = {}  # what the browser drives on each GPIO
        self.analog: dict[int, float] = {}
        self.running = False
        self.sim_ms = 0
        self._speed = (time.monotonic(), 0)
        self.speed = 0.0
        self._serial = bytearray()
        self._pins: list[dict[str, Any]] = []
        self._dropped = False
        self._decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")

    async def send(self, msg: dict[str, Any]) -> None:
        await self.ws.send_json(msg)

    async def handle(self, msg: dict[str, Any]) -> None:
        kind = msg.get("type")
        if kind == "load":
            board = BOARDS.get(msg.get("board", ""))
            if not board:
                raise SessionError(f"Unsupported board: {msg.get('board')}")
            try:
                image = base64.b64decode(msg.get("flash", ""), validate=True)
            except (binascii.Error, TypeError):
                raise SessionError("The flash image is not valid base64.") from None
            try:
                self.flash = flash_image(board, image)
            except BadImage as e:
                raise SessionError(str(e)) from None
            self.board = board
            await self.restart()
            return await self.send({"type": "loaded"})

        if not self.qemu or not self.board:
            raise SessionError("No program loaded")
        if kind == "status":
            pass  # keep-alive and status request
        elif kind == "pause":
            await self.qemu.qmp("stop")
            self.running = False
        elif kind == "resume":
            await self.qemu.qmp("cont")
            self.running = True
            self._speed = (time.monotonic(), self.sim_ms)
        elif kind == "reset":
            await self.restart()
        elif kind in ("setPin", "releasePin"):
            gpio = gpio_of(self.board, msg.get("pin"))
            level = (1 if msg.get("high") else 0) if kind == "setPin" else None
            self.inputs[gpio] = level
            await self._uart1(input_line(gpio, level))
            return
        elif kind == "setAnalog":
            gpio = gpio_of(self.board, msg.get("pin"))
            volts = msg.get("volts")
            if not isinstance(volts, int | float):
                raise SessionError("volts must be a number")
            self.analog[gpio] = float(volts)
            await self._uart1(analog_line(gpio, float(volts)))
            return
        elif kind == "serialIn":
            text = msg.get("text")
            if not isinstance(text, str) or len(text) > MAX_SERIAL_IN:
                raise SessionError(f"serialIn text must be a string of at most {MAX_SERIAL_IN}")
            writer = self.qemu.uart0[1]
            writer.write(text.encode())
            await writer.drain()
            return
        else:
            raise SessionError(f"Unknown message type: {kind}")
        await self.status()

    async def restart(self) -> None:
        await self.close_qemu()
        assert self.board
        self.qemu = Qemu(self.board, self.flash, self.cpu_s)
        await self.qemu.start()
        self.running = True
        self.sim_ms = 0
        self._speed = (time.monotonic(), 0)
        self._serial.clear()
        self._pins = []
        self._decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self.tasks = [
            asyncio.create_task(self._read_serial()),
            asyncio.create_task(self._read_harness()),
            asyncio.create_task(self._flush_loop()),
            asyncio.create_task(self._watch_exit()),
        ]

    async def _uart1(self, data: bytes) -> None:
        assert self.qemu
        writer = self.qemu.uart1[1]
        writer.write(data)
        await writer.drain()

    async def _read_serial(self) -> None:
        assert self.qemu
        reader = self.qemu.uart0[0]
        while chunk := await reader.read(4096):
            room = MAX_SERIAL_BACKLOG - len(self._serial)
            if len(chunk) > room:
                self._dropped = True
            self._serial += chunk[: max(room, 0)]

    async def _read_harness(self) -> None:
        assert self.qemu
        reader = self.qemu.uart1[0]
        while line := await reader.readline():
            event = parse_line(line.decode(errors="replace"))
            if not event:
                continue
            self.sim_ms = max(self.sim_ms, event["ms"])
            kind = event.pop("type")
            if kind == "pin":
                if len(self._pins) < 10_000:  # a sketch toggling faster than we batch
                    self._pins.append(event)
            elif kind == "ready":
                # the firmware (re)booted: give it the inputs the browser already holds
                for gpio, level in self.inputs.items():
                    await self._uart1(input_line(gpio, level))
                for gpio, volts in self.analog.items():
                    await self._uart1(analog_line(gpio, volts))
                await self._uart1(SYNC_DONE)
            elif kind == "heartbeat":
                now = time.monotonic()
                t0, ms0 = self._speed
                if now > t0:
                    self.speed = round((event["ms"] - ms0) / ((now - t0) * 1000), 3)
                self._speed = (now, event["ms"])
                await self.status()
            else:
                await self.flush()
                await self.send({"type": kind, **event})

    async def _flush_loop(self) -> None:
        while True:
            await asyncio.sleep(BATCH_S)
            await self.flush()

    async def flush(self) -> None:
        if self._pins:
            changes, self._pins = self._pins, []
            await self.send({"type": "pins", "changes": changes})
        if self._serial:
            text = self._decoder.decode(bytes(self._serial))
            self._serial.clear()
            if self._dropped:
                text += "\n[Serial output too fast; some of it was dropped]\n"
                self._dropped = False
            if text:
                await self.send({"type": "serial", "text": text})

    async def _watch_exit(self) -> None:
        assert self.qemu and self.qemu.proc
        code = await self.qemu.proc.wait()
        self.running = False
        await self.send({"type": "ended", "reason": f"The simulator stopped (exit code {code})."})

    async def status(self) -> None:
        await self.send(
            {
                "type": "status",
                "running": self.running,
                "simulatedMs": self.sim_ms,
                "speed": self.speed if self.running else 0,
            }
        )

    async def close_qemu(self) -> None:
        for t in self.tasks:
            t.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.tasks = []
        if self.qemu:
            await self.qemu.stop()
            self.qemu = None
