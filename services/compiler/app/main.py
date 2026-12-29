"""Compiles an Arduino sketch with arduino-cli: Intel HEX for AVR boards, a raw flash image
(base64) for the Raspberry Pi Pico.

The sketch is untrusted user code: run this service in a container with no network,
capped CPU/RAM and a read-only root filesystem (see docker-compose.yml).
"""

import asyncio
import base64
import contextlib
import hashlib
import os
import shutil
import signal
import subprocess
import tempfile
from functools import cache
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from app.cache import LRUCache, cache_key
from app.errors import CompileError, parse_errors
from app.limits import ConcurrencyLimiter, RateLimiter

ARDUINO_CLI = os.environ.get("ARDUINO_CLI", "arduino-cli")
TIMEOUT_S = float(os.environ.get("COMPILE_TIMEOUT_S", "30"))
# The Pico core is large: the first compile in a fresh container builds it (about 10 s locally,
# over 30 s on a 1-CPU CI runner). Later compiles reuse the build cache and take about 1 s.
PICO_TIMEOUT_S = float(os.environ.get("PICO_COMPILE_TIMEOUT_S", "90"))
MAX_SKETCH_BYTES = 64 * 1024
DEFAULT_BOARDS = [
    "arduino:avr:uno",
    "arduino:avr:nano",
    "arduino:avr:mega",
    # ATmega32U4 boards: Serial is the chip's own USB port.
    "arduino:avr:leonardo",
    "arduino:avr:micro",
    "arduino:avr:pro:cpu=16MHzatmega328",
    # Franzininho: ATtiny85 at 16 MHz from its PLL, as the board ships.
    "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
    "rp2040:rp2040:rpipico",
    "rp2040:rp2040:rpipicow",
    # Same RP2040 core; the variant maps the Nano's header names (D2 is GPIO 25, D13 GPIO 6).
    "rp2040:rp2040:arduino_nano_connect",
]
# Each compiler image sets the boards its cores support (the ESP32 image is separate, see
# Dockerfile.esp32). Space-separated: board options use commas ("chip=85,clock=16pll").
ALLOWED_BOARDS = set(os.environ.get("ALLOWED_BOARDS", "").split() or DEFAULT_BOARDS)
# Compiled board cores, shared by all compiles (see core_cache).
CORES = (
    Path(os.environ.get("ARDUINO_BUILD_CACHE_PATH", f"{tempfile.gettempdir()}/arduino-cache"))
    / "cores"
)
ESP32_BOARDS = {"esp32:esp32:esp32", "esp32:esp32:esp32s3", "esp32:esp32:esp32c3"}

# ESP32 sketches get the simulation harness, which reports pin activity on UART1. The
# functions the core does not mark weak are swapped in with the linker's --wrap.
SIM_HARNESS = Path(__file__).parent / "shims" / "iotsprout_sim.cpp"
WRAPPED = ["analogWrite", "ledcAttach", "ledcAttachChannel", "ledcWrite"]
WRAPPED += ["_Z4tonehjm", "_Z6noToneh"]  # tone(uint8_t, unsigned, unsigned long), noTone
ESP32_LINK_FLAGS = " ".join(f"-Wl,--wrap={name}" for name in WRAPPED)

# Set TRUST_PROXY_HEADER=x-forwarded-for only when a trusted proxy in front sets it;
# otherwise clients could spoof it to dodge the rate limit.
TRUST_PROXY_HEADER = os.environ.get("TRUST_PROXY_HEADER", "").lower()

app = FastAPI(title="IoTSprout compiler")
results: LRUCache["CompileResponse"] = LRUCache(int(os.environ.get("CACHE_ENTRIES", "500")))
rate_limiter = RateLimiter(int(os.environ.get("RATE_LIMIT_PER_MIN", "10")), window_s=60)
compile_slots = ConcurrencyLimiter(
    int(os.environ.get("MAX_CONCURRENT_COMPILES", "2")),
    queue_timeout_s=float(os.environ.get("QUEUE_TIMEOUT_S", "10")),
)


class CompileRequest(BaseModel):
    code: str = Field(max_length=MAX_SKETCH_BYTES)
    board: str = "arduino:avr:uno"


class CompileResponse(BaseModel):
    ok: bool
    hex: str | None = None
    # Raw flash image for boards without a HEX output (Pico): base64, loaded at 0x10000000.
    bin: str | None = None
    # ESP32 only: base64 of the merged flash image (bootloader, partition table, app at
    # their flash offsets), with the trailing 0xFF padding removed. Pad it back with 0xFF
    # to the flash size (4 MB) before giving it to QEMU.
    flash: str | None = None
    log: str
    errors: list[CompileError] = []
    cached: bool = False


@cache
def toolchain_version() -> str:
    """arduino-cli and installed cores, so a toolchain upgrade invalidates the cache."""
    try:
        out = subprocess.run(
            [ARDUINO_CLI, "version"], check=False, capture_output=True, text=True, timeout=10
        ).stdout
        cores = subprocess.run(
            [ARDUINO_CLI, "core", "list"], check=False, capture_output=True, text=True, timeout=10
        ).stdout
        harness = hashlib.sha256(SIM_HARNESS.read_bytes()).hexdigest()
        return out + cores + harness
    except (OSError, subprocess.TimeoutExpired):
        return "unknown"


def client_id(request: Request) -> str:
    if TRUST_PROXY_HEADER:
        forwarded = request.headers.get(TRUST_PROXY_HEADER, "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/compile", response_model=CompileResponse)
async def compile_sketch(req: CompileRequest, request: Request) -> CompileResponse:
    if req.board not in ALLOWED_BOARDS:
        raise HTTPException(400, f"Unsupported board: {req.board}")

    key = cache_key(req.code, req.board, toolchain_version())
    if hit := results.get(key):
        return hit.model_copy(update={"cached": True})

    # Cache hits are free, so only real compiles count against the limit.
    if not rate_limiter.allow(client_id(request)):
        raise HTTPException(429, "Too many compiles. Wait a minute and try again.")
    if not await compile_slots.acquire():
        raise HTTPException(503, "The compiler is busy. Try again in a few seconds.")
    try:
        result = await run_compile(req)
    finally:
        compile_slots.release()

    if not result.log.startswith("Compile timed out"):
        results.put(key, result)
    return result


def kill_group(pid: int) -> None:
    """Kills arduino-cli and every process it started (gcc, cc1plus, ld). Killing only
    arduino-cli would leave a slow compile running after its slot was given back."""
    try:
        os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def core_cache(build_cache: Path) -> None:
    """Fills a compile's own build cache with links to the shared cores. arduino-cli keeps every
    build in its cache for 30 days, which would fill the /tmp tmpfs, and with --build-path it
    does not cache cores at all; so each compile gets a cache that is removed with it."""
    CORES.mkdir(parents=True, exist_ok=True)
    (build_cache / "cores").mkdir(parents=True)
    for core in CORES.iterdir():
        (build_cache / "cores" / core.name).symlink_to(core)


def share_cores(build_cache: Path) -> None:
    """Moves newly built cores to the shared cache. A rename is atomic, so another compile never
    reads a half-written core."""
    for core in (build_cache / "cores").iterdir():
        if not core.is_symlink():
            # Another compile may have shared the same core first.
            with contextlib.suppress(OSError):
                core.rename(CORES / core.name)


async def run_compile(req: CompileRequest) -> CompileResponse:
    timeout_s = PICO_TIMEOUT_S if req.board.startswith("rp2040:") else TIMEOUT_S
    with tempfile.TemporaryDirectory(prefix="sketch-") as tmp:
        sketch_dir = Path(tmp) / "sketch"
        out_dir = Path(tmp) / "out"
        build_cache = Path(tmp) / "cache"
        core_cache(build_cache)
        sketch_dir.mkdir()
        (sketch_dir / "sketch.ino").write_text(req.code, encoding="utf-8")
        esp32 = req.board in ESP32_BOARDS
        extra: list[str] = []
        if esp32:
            shutil.copy(SIM_HARNESS, sketch_dir / SIM_HARNESS.name)
            extra = ["--build-property", f"compiler.c.elf.extra_flags={ESP32_LINK_FLAGS}"]

        # argv list, never a shell: user input only ever reaches the .ino file
        proc = await asyncio.create_subprocess_exec(
            ARDUINO_CLI,
            "compile",
            "--no-color",
            "--fqbn",
            req.board,
            *extra,
            "--output-dir",
            str(out_dir),
            str(sketch_dir),
            env={**os.environ, "ARDUINO_BUILD_CACHE_PATH": str(build_cache)},
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            # Its own process group, so a timeout also stops the compilers it started.
            start_new_session=True,
        )
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout_s)
        except TimeoutError:
            kill_group(proc.pid)
            await proc.wait()
            return CompileResponse(ok=False, log=f"Compile timed out after {timeout_s:.0f}s")

        if proc.returncode == 0:
            share_cores(build_cache)
        log = out.decode(errors="replace").replace(tmp, "")
        if esp32:
            image = out_dir / "sketch.ino.merged.bin"
            if proc.returncode != 0 or not image.exists():
                return CompileResponse(ok=False, log=log, errors=parse_errors(log))
            flash = base64.b64encode(image.read_bytes().rstrip(b"\xff")).decode()
            return CompileResponse(ok=True, flash=flash, log=log)
        hex_file = out_dir / "sketch.ino.hex"
        bin_file = out_dir / "sketch.ino.bin"
        if proc.returncode != 0:
            return CompileResponse(ok=False, log=log, errors=parse_errors(log))
        if hex_file.exists():
            return CompileResponse(ok=True, hex=hex_file.read_text(), log=log)
        if bin_file.exists():
            image = base64.b64encode(bin_file.read_bytes()).decode()
            return CompileResponse(ok=True, bin=image, log=log)
        return CompileResponse(ok=False, log=log, errors=parse_errors(log))
