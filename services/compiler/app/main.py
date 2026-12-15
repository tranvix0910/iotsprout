"""Compiles an Arduino sketch to Intel HEX with arduino-cli.

The sketch is untrusted user code: run this service in a container with no network,
capped CPU/RAM and a read-only root filesystem (see docker-compose.yml).
"""

import asyncio
import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

ARDUINO_CLI = os.environ.get("ARDUINO_CLI", "arduino-cli")
TIMEOUT_S = float(os.environ.get("COMPILE_TIMEOUT_S", "30"))
MAX_SKETCH_BYTES = 64 * 1024
ALLOWED_BOARDS = {"arduino:avr:uno", "arduino:avr:nano", "arduino:avr:mega"}

app = FastAPI(title="IoTSprout compiler")


class CompileRequest(BaseModel):
    code: str = Field(max_length=MAX_SKETCH_BYTES)
    board: str = "arduino:avr:uno"


class CompileResponse(BaseModel):
    ok: bool
    hex: str | None = None
    log: str


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/compile", response_model=CompileResponse)
async def compile_sketch(req: CompileRequest) -> CompileResponse:
    if req.board not in ALLOWED_BOARDS:
        raise HTTPException(400, f"Unsupported board: {req.board}")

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
            out, _ = await asyncio.wait_for(proc.communicate(), TIMEOUT_S)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            return CompileResponse(ok=False, log=f"Compile timed out after {TIMEOUT_S:.0f}s")

        log = out.decode(errors="replace").replace(tmp, "")
        hex_file = out_dir / "sketch.ino.hex"
        if proc.returncode != 0 or not hex_file.exists():
            return CompileResponse(ok=False, log=log)
        return CompileResponse(ok=True, hex=hex_file.read_text(), log=log)
