"""Runs against a real compiler container. Skipped unless COMPILER_URL is set, e.g.

COMPILER_URL=http://127.0.0.1:8010 uv run pytest -m integration
"""

import os
from pathlib import Path

import httpx
import pytest

URL = os.environ.get("COMPILER_URL")
SKETCHES = Path(__file__).parent / "sketches"
BLINK = Path(__file__).parents[3] / "packages/sim-core/test/fixtures/blink.ino"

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
    ["arduino:avr:nano", "arduino:avr:mega", "ATTinyCore:avr:attinyx5:chip=85,clock=16pll"],
)
def test_other_boards(board: str):
    assert compile_code(BLINK.read_text(), board)["ok"]


def test_repeat_request_is_cached():
    code = BLINK.read_text() + "\n// cache probe\n"
    compile_code(code)
    assert compile_code(code)["cached"] is True
