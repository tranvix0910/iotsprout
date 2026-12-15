"""Compiles an Arduino sketch with arduino-cli: Intel HEX for AVR boards, a raw flash image
(base64) for the Raspberry Pi Pico.

The sketch is untrusted user code: run this service in a container with no network,
capped CPU/RAM and a read-only root filesystem (see docker-compose.yml).
"""

import asyncio
import base64
import os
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
ALLOWED_BOARDS = {
    "arduino:avr:uno",
    "arduino:avr:nano",
    "arduino:avr:mega",
    # Franzininho: ATtiny85 at 16 MHz from its PLL, as the board ships.
    "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
    "rp2040:rp2040:rpipico",
}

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
        return out + cores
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


async def run_compile(req: CompileRequest) -> CompileResponse:
    timeout_s = PICO_TIMEOUT_S if req.board.startswith("rp2040:") else TIMEOUT_S
    with tempfile.TemporaryDirectory(prefix="sketch-") as tmp:
        sketch_dir = Path(tmp) / "sketch"
        out_dir = Path(tmp) / "out"
        sketch_dir.mkdir()
        (sketch_dir / "sketch.ino").write_text(req.code, encoding="utf-8")

        # argv list, never a shell: user input only ever reaches the .ino file
        proc = await asyncio.create_subprocess_exec(
            ARDUINO_CLI,
            "compile",
            "--no-color",
            "--fqbn",
            req.board,
            "--output-dir",
            str(out_dir),
            str(sketch_dir),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout_s)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            return CompileResponse(ok=False, log=f"Compile timed out after {timeout_s:.0f}s")

        log = out.decode(errors="replace").replace(tmp, "")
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
