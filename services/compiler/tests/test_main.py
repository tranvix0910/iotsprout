import asyncio
import base64
import json
import os
import signal
import stat
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main
from app.cache import LRUCache
from app.limits import ConcurrencyLimiter, RateLimiter

FAKE_HEX = ":00000001FF\n"
FAKE_BIN = bytes([0x00, 0x20, 0x04, 0x20, 0xFF])


def fake_cli(tmp_path: Path, exit_code: int, sleep: float = 0, output: str = "hex") -> str:
    """A stand-in for arduino-cli that writes a .hex (or a Pico .bin) into --output-dir."""
    write = (
        f"(out / 'sketch.ino.hex').write_text({FAKE_HEX!r})\n"
        if output == "hex"
        else f"(out / 'sketch.ino.bin').write_bytes({FAKE_BIN!r})\n"
        if output == "bin"
        else ""
    )
    script = tmp_path / "fake-arduino-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import sys, time, pathlib\n"
        f"time.sleep({sleep})\n"
        "out = pathlib.Path(sys.argv[sys.argv.index('--output-dir') + 1])\n"
        "out.mkdir(parents=True, exist_ok=True)\n" + write + "print('compiled')\n"
        f"sys.exit({exit_code})\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    return str(script)


@pytest.fixture
def client(monkeypatch):
    # fresh limits and cache per test; module-level state would leak between tests
    monkeypatch.setattr(main, "results", LRUCache(100))
    monkeypatch.setattr(main, "rate_limiter", RateLimiter(limit=100, window_s=60))
    monkeypatch.setattr(main, "compile_slots", ConcurrencyLimiter(2, queue_timeout_s=1))
    monkeypatch.setattr(main, "toolchain_version", lambda: "test")
    return TestClient(main.app)


def test_compile_ok(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0))
    r = client.post("/compile", json={"code": "void setup(){} void loop(){}"})
    assert r.status_code == 200
    assert r.json() == {
        "ok": True,
        "hex": FAKE_HEX,
        "bin": None,
        "flash": None,
        "log": "compiled\n",
        "errors": [],
        "cached": False,
    }


def test_pico_returns_base64_flash_image(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, output="bin"))
    body = client.post(
        "/compile", json={"code": "void setup(){} void loop(){}", "board": "rp2040:rp2040:rpipico"}
    ).json()
    assert body["ok"] is True and body["hex"] is None
    assert base64.b64decode(body["bin"]) == FAKE_BIN


def test_success_without_any_image_is_an_error(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, output="none"))
    body = client.post("/compile", json={"code": "x"}).json()
    assert body["ok"] is False and body["hex"] is None and body["bin"] is None


def test_compile_error_returns_log(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 1))
    body = client.post("/compile", json={"code": "oops"}).json()
    assert body["ok"] is False and body["hex"] is None


def test_timeout(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, sleep=5))
    monkeypatch.setattr(main, "TIMEOUT_S", 0.5)
    body = client.post("/compile", json={"code": "x"}).json()
    assert body["ok"] is False and "timed out" in body["log"]


def test_build_files_are_removed_and_the_core_is_shared(client, tmp_path, monkeypatch):
    # A fake arduino-cli that builds the core only when its cache has none, like the real one.
    calls = tmp_path / "calls.jsonl"
    script = tmp_path / "fake-arduino-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import json, os, pathlib, sys\n"
        "cache = pathlib.Path(os.environ['ARDUINO_BUILD_CACHE_PATH'])\n"
        "core = cache / 'cores' / 'uno'\n"
        "hit = (core / 'core.a').exists()\n"
        f"open({str(calls)!r}, 'a').write(json.dumps([str(cache), sys.argv[-1], hit]) + '\\n')\n"
        "core.mkdir(exist_ok=True)\n"
        "(core / 'core.a').write_text('core')\n"
        "(cache / 'sketches').mkdir()\n"
        "code = pathlib.Path(sys.argv[-1], 'sketch.ino').read_text()\n"
        "sys.exit('bad' in code)\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setattr(main, "ARDUINO_CLI", str(script))
    monkeypatch.setattr(main, "CORES", tmp_path / "shared" / "cores")
    for code in ("bad", "good", "again"):
        client.post("/compile", json={"code": code})
    runs = [json.loads(line) for line in calls.read_text().splitlines()]
    # A failed compile may leave a half-written core, so only the good one is shared.
    assert [hit for _, _, hit in runs] == [False, False, True]
    for cache, sketch, _ in runs:
        assert Path(cache).parent == Path(sketch).parent  # the compile's own directory
        assert not Path(cache).exists()
    assert (tmp_path / "shared" / "cores" / "uno" / "core.a").read_text() == "core"


def running(pid: int) -> bool:
    """True while the process exists and is not a zombie waiting to be reaped."""
    try:
        return Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0] != "Z"
    except FileNotFoundError:
        return False


def test_timeout_stops_the_compilers_arduino_cli_started(client, tmp_path, monkeypatch):
    # arduino-cli runs gcc as child processes; a timeout must stop them too, or a sketch that
    # compiles forever keeps using CPU after its slot is free again.
    pid_file = tmp_path / "child.pid"
    script = tmp_path / "fake-arduino-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import subprocess, sys, time\n"
        f"child = subprocess.Popen([{sys.executable!r}, '-c', 'import time; time.sleep(60)'])\n"
        f"open({str(pid_file)!r}, 'w').write(str(child.pid))\n"
        "time.sleep(60)\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setattr(main, "ARDUINO_CLI", str(script))
    monkeypatch.setattr(main, "TIMEOUT_S", 1)
    body = client.post("/compile", json={"code": "x"}).json()
    assert "timed out" in body["log"]
    child = int(pid_file.read_text())
    deadline = time.monotonic() + 5
    while running(child) and time.monotonic() < deadline:
        time.sleep(0.05)
    if running(child):
        os.kill(child, signal.SIGKILL)
        pytest.fail("the compiler's child process outlived the timeout")


def test_rejects_unknown_board(client):
    r = client.post("/compile", json={"code": "x", "board": "evil; rm -rf /"})
    assert r.status_code == 400


def test_accepts_franzininho_board():
    assert "ATTinyCore:avr:attinyx5:chip=85,clock=16pll" in main.ALLOWED_BOARDS


def test_accepts_every_board_the_web_app_offers():
    for fqbn in [
        "arduino:avr:uno",
        "arduino:avr:nano",
        "arduino:avr:mega",
        "rp2040:rp2040:arduino_nano_connect",
    ]:
        assert fqbn in main.ALLOWED_BOARDS


def test_rejects_oversized_sketch(client):
    r = client.post("/compile", json={"code": "x" * (main.MAX_SKETCH_BYTES + 1)})
    assert r.status_code == 422


def test_identical_request_is_served_from_cache(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, sleep=0.3))
    body = {"code": "void setup(){} void loop(){}"}
    assert client.post("/compile", json=body).json()["cached"] is False
    t0 = time.perf_counter()
    second = client.post("/compile", json=body).json()
    assert second["cached"] is True and second["hex"] == FAKE_HEX
    assert time.perf_counter() - t0 < 0.05


def test_pico_gets_its_own_timeout(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, sleep=0.6, output="bin"))
    monkeypatch.setattr(main, "TIMEOUT_S", 0.3)
    monkeypatch.setattr(main, "PICO_TIMEOUT_S", 5)
    pico = client.post("/compile", json={"code": "x", "board": "rp2040:rp2040:rpipico"}).json()
    assert pico["ok"] is True
    uno = client.post("/compile", json={"code": "x"}).json()
    assert uno["ok"] is False and "timed out after 0s" in uno["log"]


def test_timeouts_are_not_cached(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0, sleep=5))
    monkeypatch.setattr(main, "TIMEOUT_S", 0.3)
    client.post("/compile", json={"code": "x"})
    assert len(main.results) == 0


def test_rate_limit_returns_429(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0))
    monkeypatch.setattr(main, "rate_limiter", RateLimiter(limit=10, window_s=60))
    codes = [client.post("/compile", json={"code": f"// {i}"}).status_code for i in range(11)]
    assert codes == [200] * 10 + [429]


def test_cache_hits_do_not_count_against_rate_limit(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0))
    monkeypatch.setattr(main, "rate_limiter", RateLimiter(limit=1, window_s=60))
    codes = [client.post("/compile", json={"code": "same"}).status_code for _ in range(5)]
    assert codes == [200] * 5


def test_busy_compiler_returns_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_cli(tmp_path, 0))
    slots = ConcurrencyLimiter(1, queue_timeout_s=0.05)
    asyncio.run(slots.acquire())  # occupy the only slot
    monkeypatch.setattr(main, "compile_slots", slots)
    assert client.post("/compile", json={"code": "x"}).status_code == 503


def test_compile_error_is_structured(client, tmp_path, monkeypatch):
    script = tmp_path / "gcc-error"
    script.write_text(
        f"#!{sys.executable}\n"
        "import sys\n"
        "print('/tmp/x/sketch/sketch.ino:2:3: error: oops')\n"
        "sys.exit(1)\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setattr(main, "ARDUINO_CLI", str(script))
    [err] = client.post("/compile", json={"code": "x"}).json()["errors"]
    assert (err["line"], err["column"], err["message"]) == (2, 3, "oops")


def fake_esp32_cli(tmp_path: Path) -> str:
    """Writes a merged flash image and records the argv and sketch folder it was given."""
    script = tmp_path / "fake-esp32-cli"
    script.write_text(
        f"#!{sys.executable}\n"
        "import sys, pathlib, json\n"
        "out = pathlib.Path(sys.argv[sys.argv.index('--output-dir') + 1])\n"
        "out.mkdir(parents=True, exist_ok=True)\n"
        "(out / 'sketch.ino.merged.bin').write_bytes(b'\\xe9app\\xff' + b'\\xff' * 100)\n"
        "sketch = pathlib.Path(sys.argv[-1])\n"
        f"pathlib.Path({str(tmp_path / 'call.json')!r}).write_text(json.dumps("
        "{'argv': sys.argv[1:], 'files': sorted(p.name for p in sketch.iterdir())}))\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    return str(script)


def test_esp32_returns_trimmed_flash_image_and_adds_harness(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "ARDUINO_CLI", fake_esp32_cli(tmp_path))
    monkeypatch.setattr(main, "ALLOWED_BOARDS", {"esp32:esp32:esp32"})
    body = client.post("/compile", json={"code": "x", "board": "esp32:esp32:esp32"}).json()
    assert body["ok"] and body["hex"] is None
    assert base64.b64decode(body["flash"]) == b"\xe9app"
    call = json.loads((tmp_path / "call.json").read_text())
    assert call["files"] == ["iotsprout_sim.cpp", "sketch.ino"]
    assert "compiler.c.elf.extra_flags=" + main.ESP32_LINK_FLAGS in call["argv"]
    assert "-Wl,--wrap=analogWrite" in main.ESP32_LINK_FLAGS


def test_board_list_comes_from_the_image(client):
    # the default (AVR) image must reject ESP32 boards; the ESP32 image allows them
    assert "esp32:esp32:esp32" not in main.ALLOWED_BOARDS
    r = client.post("/compile", json={"code": "x", "board": "esp32:esp32:esp32"})
    assert r.status_code == 400


def test_allowed_boards_env_is_space_separated(monkeypatch):
    # board options contain commas, so the list is split on whitespace
    import importlib

    monkeypatch.setenv(
        "ALLOWED_BOARDS", "esp32:esp32:esp32 ATTinyCore:avr:attinyx5:chip=85,clock=16pll"
    )
    try:
        reloaded = importlib.reload(main)
        assert reloaded.ALLOWED_BOARDS == {
            "esp32:esp32:esp32",
            "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
        }
    finally:
        monkeypatch.delenv("ALLOWED_BOARDS")
        importlib.reload(main)
