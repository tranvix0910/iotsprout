import stat
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main

FAKE_HEX = ":00000001FF\n"


def fake_cli(tmp_path: Path, exit_code: int, sleep: float = 0) -> str:
    """A stand-in for arduino-cli that writes a .hex into --output-dir."""
    script = tmp_path / "fake-arduino-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import sys, time, pathlib\n"
        f"time.sleep({sleep})\n"
        "out = pathlib.Path(sys.argv[sys.argv.index('--output-dir') + 1])\n"
        "out.mkdir(parents=True, exist_ok=True)\n"
        f"(out / 'sketch.ino.hex').write_text({FAKE_HEX!r})\n"
        "print('compiled')\n"
        f"sys.exit({exit_code})\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    return str(script)


@pytest.fixture
def client():
    return TestClient(main.app)


def test_compile_ok(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0))
    r = client.post("/compile", json={"code": "void setup(){} void loop(){}"})
    assert r.status_code == 200
    assert r.json() == {"ok": True, "hex": FAKE_HEX, "log": "compiled\n"}


def test_compile_error_returns_log(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 1))
    body = client.post("/compile", json={"code": "oops"}).json()
    assert body["ok"] is False and body["hex"] is None


def test_timeout(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, sleep=5))
    monkeypatch.setattr(main, "TIMEOUT_S", 0.5)
    body = client.post("/compile", json={"code": "x"}).json()
    assert body["ok"] is False and "timed out" in body["log"]


def test_rejects_unknown_board(client):
    r = client.post("/compile", json={"code": "x", "board": "evil; rm -rf /"})
    assert r.status_code == 400


def test_rejects_oversized_sketch(client):
    r = client.post("/compile", json={"code": "x" * (main.MAX_SKETCH_BYTES + 1)})
    assert r.status_code == 422
