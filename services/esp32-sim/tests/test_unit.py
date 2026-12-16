"""Unit tests that need no QEMU: the harness protocol, image checks and session limits."""

import hashlib
import hmac
import importlib
import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import harness, main
from app.qemu import BOARDS, FLASH_BYTES, BadImage, flash_image
from app.session import SessionError, gpio_of

ESP32 = BOARDS["esp32:esp32:esp32"]
C3 = BOARDS["esp32:esp32:esp32c3"]


def test_parse_harness_lines():
    assert harness.parse_line("D 2 1 500\n") == {
        "type": "pin",
        "pin": "GPIO2",
        "high": True,
        "ms": 500,
    }
    assert harness.parse_line("P 5 128 255 1000 9") == {
        "type": "pwm",
        "pin": "GPIO5",
        "duty": pytest.approx(128 / 255),
        "freqHz": 1000,
        "ms": 9,
    }
    assert harness.parse_line("P 5 9 0 1000 9")["duty"] == 0.0  # no division by zero
    assert harness.parse_line("T 18 440 0 3")["freqHz"] == 440
    assert harness.parse_line("R 0") == {"type": "ready", "ms": 0}
    assert harness.parse_line("H 1000") == {"type": "heartbeat", "ms": 1000}


@pytest.mark.parametrize("line", ["D 2 x 5", "D 2 1", "Z 1 2 3", "boot log text", "P 1 2 3 4"])
def test_unknown_or_malformed_lines_are_ignored(line):
    assert harness.parse_line(line) is None


def test_input_and_analog_lines():
    assert harness.input_line(4, 1) == b"I 4 1\n"
    assert harness.input_line(4, None) == b"I 4 2\n"
    assert harness.analog_line(34, 1.65) == b"A 34 1650\n"
    assert harness.analog_line(34, 9) == b"A 34 3300\n"  # clamped to 3.3 V
    assert harness.analog_line(34, -1) == b"A 34 0\n"


def test_flash_image_checks_magic_offset_and_size():
    image = b"\xff" * 0x1000 + b"\xe9" + b"\x00" * 15
    assert len(flash_image(ESP32, image)) == FLASH_BYTES
    with pytest.raises(BadImage):
        flash_image(C3, image)  # the C3 image starts at offset 0
    with pytest.raises(BadImage):
        flash_image(ESP32, b"\xe9")  # too short for the ESP32 bootloader offset
    with pytest.raises(BadImage):
        flash_image(ESP32, image + b"\x00" * FLASH_BYTES)


def test_gpio_names_are_validated_per_board():
    assert gpio_of(ESP32, "GPIO39") == 39
    assert gpio_of(C3, "GPIO21") == 21
    for bad in ["GPIO40", "GPIO-1", "D2", "GPIO002", 2, None]:
        with pytest.raises(SessionError):
            gpio_of(ESP32, bad)
    with pytest.raises(SessionError):
        gpio_of(C3, "GPIO22")


def test_health_reports_limits():
    with TestClient(main.app) as client:
        assert client.get("/health").json() == {
            "status": "ok",
            "sessions": 0,
            "maxSessions": main.MAX_SESSIONS,
            "sessionTimeoutS": main.SESSION_TIMEOUT_S,
        }


def test_messages_before_load_and_bad_loads_get_errors():
    with TestClient(main.app) as client, client.websocket_connect("/session") as ws:
        ws.send_text("[]")
        assert ws.receive_json()["message"] == "Messages must be JSON objects."
        ws.send_json({"type": "pause"})
        assert ws.receive_json()["message"] == "No program loaded"
        ws.send_json({"type": "load", "board": "arduino:avr:uno", "flash": ""})
        assert "Unsupported board" in ws.receive_json()["message"]
        ws.send_json({"type": "load", "board": "esp32:esp32:esp32", "flash": "!!"})
        assert "base64" in ws.receive_json()["message"]
        ws.send_json({"type": "load", "board": "esp32:esp32:esp32", "flash": "AAAA"})
        assert "not a flash image" in ws.receive_json()["message"]


def test_origin_allow_list(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://iotsprout.example")
    reloaded = importlib.reload(main)
    try:
        with TestClient(reloaded.app) as client:
            evil = client.websocket_connect("/session", headers={"origin": "https://evil"})
            with pytest.raises(WebSocketDisconnect), evil as ws:
                ws.receive_json()
            with client.websocket_connect(
                "/session", headers={"origin": "https://iotsprout.example"}
            ) as ws:
                ws.send_json({"type": "status"})
                assert ws.receive_json()["type"] == "error"  # accepted, but nothing loaded
    finally:
        monkeypatch.delenv("ALLOWED_ORIGINS")
        importlib.reload(main)


def test_max_sessions_turns_extra_clients_away(monkeypatch):
    monkeypatch.setattr(main, "MAX_SESSIONS", 1)
    with TestClient(main.app) as client, client.websocket_connect("/session") as first:
        first.send_json({"type": "status"})
        first.receive_json()
        with client.websocket_connect("/session") as second:
            assert "busy" in second.receive_json()["message"]


def _ticket(secret: str, expiry: int) -> str:
    return (
        f"{expiry}." + hmac.new(secret.encode(), str(expiry).encode(), hashlib.sha256).hexdigest()
    )


def test_session_tickets():
    secret = "s" * 32
    now = 1_000_000
    assert main.ticket_ok("anything", secret="")  # no secret: open (development)
    assert main.ticket_ok(_ticket(secret, now + 60), secret, now)
    assert not main.ticket_ok(_ticket(secret, now - 1), secret, now)  # expired
    assert not main.ticket_ok(_ticket(secret, now + 3600), secret, now)  # too far ahead
    assert not main.ticket_ok(_ticket("other" * 8, now + 60), secret, now)
    assert not main.ticket_ok("", secret, now)
    assert not main.ticket_ok("x.y", secret, now)


def test_sessions_need_a_ticket_when_a_secret_is_set(monkeypatch):
    monkeypatch.setattr(main, "SESSION_SECRET", "s" * 32)
    with TestClient(main.app) as client:
        with pytest.raises(WebSocketDisconnect), client.websocket_connect("/session") as ws:
            ws.receive_json()
        ticket = _ticket("s" * 32, int(time.time()) + 60)
        with client.websocket_connect(f"/session?ticket={ticket}") as ws:
            ws.send_json({"type": "status"})
            assert ws.receive_json()["type"] == "error"  # accepted, but nothing loaded
