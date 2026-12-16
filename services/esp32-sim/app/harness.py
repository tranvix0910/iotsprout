"""The line protocol spoken on UART1 by the harness the compiler links into ESP32 sketches.

See services/compiler/app/shims/iotsprout_sim.cpp for the firmware side.
"""

from typing import Any


def parse_line(line: str) -> dict[str, Any] | None:
    """One firmware line to an event for the browser, or None for lines we do not know."""
    kind, *rest = line.split()
    try:
        nums = [int(x) for x in rest]
    except ValueError:
        return None
    if kind == "D" and len(nums) == 3:
        gpio, level, ms = nums
        return {"type": "pin", "pin": f"GPIO{gpio}", "high": level == 1, "ms": ms}
    if kind == "P" and len(nums) == 5:
        gpio, duty, top, freq, ms = nums
        return {
            "type": "pwm",
            "pin": f"GPIO{gpio}",
            "duty": min(duty / top, 1.0) if top else 0.0,
            "freqHz": freq,
            "ms": ms,
        }
    if kind == "T" and len(nums) == 4:
        gpio, freq, duration, ms = nums
        return {
            "type": "tone",
            "pin": f"GPIO{gpio}",
            "freqHz": freq,
            "durationMs": duration,
            "ms": ms,
        }
    if kind in ("R", "H") and len(nums) == 1:
        return {"type": "ready" if kind == "R" else "heartbeat", "ms": nums[0]}
    return None


def input_line(gpio: int, level: int | None) -> bytes:
    """Drive an input high (1), low (0) or release it (None)."""
    return f"I {gpio} {2 if level is None else level}\n".encode()


def analog_line(gpio: int, volts: float) -> bytes:
    millivolts = round(min(max(volts, 0.0), 3.3) * 1000)
    return f"A {gpio} {millivolts}\n".encode()


SYNC_DONE = b"S\n"
