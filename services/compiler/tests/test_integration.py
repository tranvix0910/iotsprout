"""Runs against a real compiler container. Skipped unless COMPILER_URL is set, e.g.

COMPILER_URL=http://127.0.0.1:8010 uv run pytest -m integration
"""

import base64
import os
import struct
from pathlib import Path

import httpx
import pytest

URL = os.environ.get("COMPILER_URL")
SKETCHES = Path(__file__).parent / "sketches"
FIXTURES = Path(__file__).parents[3] / "packages/sim-core/test/fixtures"
BLINK = FIXTURES / "blink.ino"

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not URL, reason="COMPILER_URL not set"),
]


def compile_code(code: str, board: str = "arduino:avr:uno") -> dict:
    r = httpx.post(f"{URL}/compile", json={"code": code, "board": board}, timeout=120)
    r.raise_for_status()
    return r.json()


def test_blink_compiles_to_hex():
    body = compile_code(BLINK.read_text())
    assert body["ok"], body["log"]
    assert body["hex"].startswith(":") and body["hex"].rstrip().endswith(":00000001FF")


def test_syntax_error_names_the_line():
    body = compile_code("void setup() {\n  pinMod(13, OUTPUT);\n}\nvoid loop() {}\n")
    assert not body["ok"] and body["hex"] is None
    [err] = [e for e in body["errors"] if e["severity"] == "error"]
    assert (err["line"], err["column"]) == (2, 3)
    assert "pinMod" in err["message"]


@pytest.mark.parametrize("sketch", sorted(SKETCHES.glob("*.ino")), ids=lambda p: p.stem)
def test_preinstalled_library_compiles(sketch: Path):
    body = compile_code(sketch.read_text())
    assert body["ok"], body["log"]


@pytest.mark.parametrize(
    "board",
    [
        "arduino:avr:nano",
        "arduino:avr:mega",
        "arduino:avr:leonardo",
        "arduino:avr:micro",
        "arduino:avr:pro:cpu=16MHzatmega328",
        "ATTinyCore:avr:attinyx5:chip=85,clock=16pll",
    ],
)
def test_other_boards(board: str):
    body = compile_code(BLINK.read_text(), board)
    assert body["ok"], body["log"]
    assert body["hex"].rstrip().endswith(":00000001FF")


@pytest.mark.parametrize("board", ["rp2040:rp2040:rpipicow", "rp2040:rp2040:arduino_nano_connect"])
def test_rp2040_boards_compile_to_flash_images(board: str):
    body = compile_code((FIXTURES / "pico/blink.ino").read_text(), board)
    assert body["ok"], body["log"]
    sp, reset = struct.unpack_from("<II", base64.b64decode(body["bin"]), 0x100)
    assert 0x20000000 <= sp <= 0x20042000 and reset & 1


def test_repeat_request_is_cached():
    code = BLINK.read_text() + "\n// cache probe\n"
    compile_code(code)
    assert compile_code(code)["cached"] is True


def test_pico_blink_compiles_to_flash_image():
    body = compile_code((FIXTURES / "pico/blink.ino").read_text(), "rp2040:rp2040:rpipico")
    assert body["ok"], body["log"]
    assert body["hex"] is None
    image = base64.b64decode(body["bin"])
    # boot2 fills the first 256 bytes; the vector table follows at flash offset 0x100.
    sp, reset = struct.unpack_from("<II", image, 0x100)
    assert 0x20000000 <= sp <= 0x20042000
    assert 0x10000000 <= reset < 0x10000000 + len(image) and reset & 1


def test_nano_rp2040_connect_compiles_with_its_pin_names():
    code = "void setup() { pinMode(D2, OUTPUT); }\nvoid loop() { digitalWrite(D2, HIGH); }\n"
    body = compile_code(code, "rp2040:rp2040:arduino_nano_connect")
    assert body["ok"], body["log"]
    assert body["bin"]


def test_pico_serial_sketch_compiles():
    body = compile_code((FIXTURES / "pico/serial_hello.ino").read_text(), "rp2040:rp2040:rpipico")
    assert body["ok"], body["log"]


def test_pico_syntax_error_names_the_line():
    body = compile_code(
        "void setup() {\n  pinMod(25, OUTPUT);\n}\nvoid loop() {}\n", "rp2040:rp2040:rpipico"
    )
    assert not body["ok"] and body["bin"] is None
    [err] = [e for e in body["errors"] if e["severity"] == "error"]
    assert err["line"] == 2 and "pinMod" in err["message"]
