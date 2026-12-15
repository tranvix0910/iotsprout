"""ESP32 simulation service: one WebSocket session drives one Espressif QEMU process.

Firmware is untrusted. Run this service in a container with a read-only root, no network
route out, capped CPU, memory and process count (see README.md). Inside it, each session
has a wall-clock limit, and QEMU gets CPU, memory and file-size rlimits.
"""

import asyncio
import json
import os
from contextlib import suppress

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from app.session import Session, SessionError

MAX_SESSIONS = int(os.environ.get("MAX_SESSIONS", "4"))
SESSION_TIMEOUT_S = float(os.environ.get("SESSION_TIMEOUT_S", "600"))
IDLE_TIMEOUT_S = float(os.environ.get("IDLE_TIMEOUT_S", "120"))
# A 4 MB image is about 5.6 MB in base64; nothing else comes close. uvicorn enforces the
# same cap on the socket (--ws-max-size in the Dockerfile); this check covers other servers.
MAX_MESSAGE_BYTES = 6 * 1024 * 1024
# Origins allowed to open a session, comma-separated. Empty allows any (local development).
ALLOWED_ORIGINS = {o for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o}

app = FastAPI(title="IoTSprout ESP32 simulator")
active: set[Session] = set()


@app.get("/health")
def health() -> dict[str, int | float | str]:
    return {
        "status": "ok",
        "sessions": len(active),
        "maxSessions": MAX_SESSIONS,
        "sessionTimeoutS": SESSION_TIMEOUT_S,
    }


@app.websocket("/session")
async def session(ws: WebSocket) -> None:
    origin = ws.headers.get("origin", "")
    if ALLOWED_ORIGINS and origin not in ALLOWED_ORIGINS:
        await ws.close(code=1008, reason="Origin not allowed")
        return
    await ws.accept()
    if len(active) >= MAX_SESSIONS:
        await ws.send_json({"type": "error", "message": "The simulator is busy. Try again soon."})
        await ws.close(code=1013)
        return

    s = Session(ws, cpu_s=int(SESSION_TIMEOUT_S) + 30)
    active.add(s)
    reason = "Session closed."
    try:
        async with asyncio.timeout(SESSION_TIMEOUT_S):
            await _serve(s)
    except TimeoutError:
        reason = f"The session reached its {SESSION_TIMEOUT_S:.0f} s limit."
    except WebSocketDisconnect:
        reason = ""
    finally:
        active.discard(s)
        await s.close_qemu()
        if reason:
            with suppress(Exception):
                await ws.send_json({"type": "ended", "reason": reason})
                await ws.close()


async def _serve(s: Session) -> None:
    while True:
        try:
            async with asyncio.timeout(IDLE_TIMEOUT_S):
                raw = await s.ws.receive_text()
        except TimeoutError:
            # an open tab sends at least a status ping; nothing for this long means it is gone
            raise WebSocketDisconnect(code=1000) from None
        if len(raw) > MAX_MESSAGE_BYTES:
            await s.send({"type": "error", "message": "Message too large."})
            continue
        try:
            msg = json.loads(raw)
            if not isinstance(msg, dict):
                raise SessionError("Messages must be JSON objects.")
            await s.handle(msg)
        except (SessionError, ValueError, RuntimeError) as e:
            await s.send({"type": "error", "message": str(e)})
