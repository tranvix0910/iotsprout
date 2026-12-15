"""Runs one Espressif QEMU process per session.

QEMU is GPL-2.0. We run the official release binary as a separate, unmodified program and
talk to it only through unix sockets: UART0 (the sketch's Serial), UART1 (the pin harness)
and QMP (pause and resume). We never link, modify or ship patches to it.
"""

import asyncio
import json
import os
import resource
import tempfile
from dataclasses import dataclass
from pathlib import Path

QEMU_DIR = Path(os.environ.get("QEMU_DIR", "/opt/qemu"))
FLASH_BYTES = 4 * 1024 * 1024  # the arduino-esp32 default "4MB" flash size


@dataclass(frozen=True)
class Board:
    machine: str
    binary: str
    gpio_count: int
    bootloader_offset: int  # where the first image header (magic 0xE9) sits in flash


BOARDS = {
    "esp32:esp32:esp32": Board("esp32", "qemu-system-xtensa", 40, 0x1000),
    "esp32:esp32:esp32s3": Board("esp32s3", "qemu-system-xtensa", 49, 0),
    "esp32:esp32:esp32c3": Board("esp32c3", "qemu-system-riscv32", 22, 0),
}


class BadImage(ValueError):
    pass


def flash_image(board: Board, image: bytes) -> bytes:
    """Checks a merged flash image from the compiler and pads it to the flash size."""
    if len(image) > FLASH_BYTES:
        raise BadImage("The flash image is larger than 4 MB.")
    if len(image) <= board.bootloader_offset or image[board.bootloader_offset] != 0xE9:
        raise BadImage("This is not a flash image for this board. Compile the sketch for it.")
    return image + b"\xff" * (FLASH_BYTES - len(image))


def _limits(cpu_s: int) -> None:
    """Runs in the child before exec. A backstop: the session also kills QEMU on time."""
    gib = 1024**3
    resource.setrlimit(resource.RLIMIT_AS, (3 * gib, 3 * gib))
    resource.setrlimit(resource.RLIMIT_FSIZE, (2 * FLASH_BYTES, 2 * FLASH_BYTES))
    resource.setrlimit(resource.RLIMIT_NOFILE, (128, 128))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s))
    os.nice(10)


async def _connect(path: Path, proc: asyncio.subprocess.Process, timeout_s: float = 10):
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout_s
    while True:
        try:
            return await asyncio.open_unix_connection(str(path))
        except (FileNotFoundError, ConnectionRefusedError):
            if proc.returncode is not None or loop.time() > deadline:
                raise RuntimeError("The simulator did not start.") from None
            await asyncio.sleep(0.02)


class Qemu:
    """One running QEMU. Call start(), then read/write the streams, then stop()."""

    def __init__(self, board: Board, flash: bytes, cpu_s: int) -> None:
        self.board = board
        self.flash = flash
        self.cpu_s = cpu_s
        self.proc: asyncio.subprocess.Process | None = None
        self._dir: tempfile.TemporaryDirectory[str] | None = None

    async def start(self) -> None:
        self._dir = tempfile.TemporaryDirectory(prefix="esp32-")
        d = Path(self._dir.name)
        (d / "flash.bin").write_bytes(self.flash)
        args = [
            str(QEMU_DIR / "bin" / self.board.binary),
            "-nodefaults",
            "-no-user-config",
            "-display",
            "none",
            "-L",
            str(QEMU_DIR / "share" / "qemu"),
            "-machine",
            self.board.machine,
            "-drive",
            f"file={d / 'flash.bin'},if=mtd,format=raw",
            "-nic",
            "none",
            "-chardev",
            f"socket,id=uart0,path={d / 'uart0'},server=on,wait=on",
            "-serial",
            "chardev:uart0",
            "-chardev",
            f"socket,id=uart1,path={d / 'uart1'},server=on,wait=on",
            "-serial",
            "chardev:uart1",
            "-qmp",
            f"unix:{d / 'qmp'},server=on,wait=off",
        ]
        self.proc = await asyncio.create_subprocess_exec(
            *args,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
            start_new_session=True,
            preexec_fn=lambda: _limits(self.cpu_s),
        )
        # QEMU opens the sockets in order and waits on each until we connect.
        self.uart0 = await _connect(d / "uart0", self.proc)
        self.uart1 = await _connect(d / "uart1", self.proc)
        self._qmp = await _connect(d / "qmp", self.proc)
        await self._qmp[0].readline()  # greeting
        await self.qmp("qmp_capabilities")

    async def qmp(self, command: str) -> None:
        reader, writer = self._qmp
        writer.write(json.dumps({"execute": command}).encode() + b"\n")
        await writer.drain()
        while True:  # skip async events until the reply
            reply = json.loads(await reader.readline() or b"{}")
            if "return" in reply or "error" in reply or not reply:
                return

    async def stop(self) -> None:
        if self.proc and self.proc.returncode is None:
            self.proc.kill()
            await self.proc.wait()
        if self._dir:
            self._dir.cleanup()
            self._dir = None
