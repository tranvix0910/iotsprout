"""T15.30 spike: can QEMU run an ESP32 sketch in lockstep with a 1 ms physics step?

Not part of the service. Run it from services/esp32-sim inside the esp32-sim image, with a
merged flash image compiled from spike/lockstep.ino (the ADDR line it prints at boot gives the three addresses):

  docker run --rm --cpus 2 -v "$PWD":/w --entrypoint python3 iotsprout-esp32-sim \\
    /w/spike/lockstep_spike.py /w/flash.bin --shift 4 --steps 3000 --sync-ms 1

QEMU starts halted (-S) with -icount and a gdbstub on a unix socket. The sketch reaches a
fixed label every SYNC_MS simulated ms; each step is: continue to the breakpoint, read the
firmware's millis(), write a sensor value, set PC past the label. Results are in docs/TASKS.md.
QEMU stays an unmodified separate program; this only speaks the GDB remote protocol to it.
"""

import argparse
import os
import re
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.qemu import BOARDS, flash_image

QEMU = Path(os.environ.get("QEMU_DIR", "/opt/qemu"))


class Gdb:
    def __init__(self, path: Path) -> None:
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.connect(str(path))
        self.sock.settimeout(10)
        self.f = self.sock.makefile("rb", buffering=0)

    def cmd(self, body: bytes) -> bytes:
        self.sock.sendall(b"$%s#%02x" % (body, sum(body) & 0xFF))
        while self.f.read(1) != b"$":
            pass
        data = b""
        while (c := self.f.read(1)) != b"#":
            data += c
        self.f.read(2)
        self.sock.sendall(b"+")
        return data


def le32(v: int) -> bytes:
    return (v & 0xFFFFFFFF).to_bytes(4, "little").hex().encode()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("flash", type=Path)
    ap.add_argument("--shift", type=int, default=4)
    ap.add_argument("--steps", type=int, default=3000)
    ap.add_argument("--sync-ms", type=int, default=1)
    ap.add_argument("--addr", help="pt,pt_end,buf in hex; read from the ADDR line if omitted")
    a = ap.parse_args()
    d = Path(tempfile.mkdtemp())
    (d / "flash.bin").write_bytes(flash_image(BOARDS["esp32:esp32:esp32"], a.flash.read_bytes()))
    base = [str(QEMU / "bin/qemu-system-xtensa"), "-nodefaults", "-no-user-config"]
    base += ["-display", "none", "-L", str(QEMU / "share/qemu"), "-machine", "esp32", "-nic"]
    base += ["none", "-drive", f"file={d / 'flash.bin'},if=mtd,format=raw", "-serial"]
    base += [f"file:{d / 'uart0'}", "-serial", "null"]
    base += [
        "-icount",
        f"shift={a.shift},sleep=off",
        "-gdb",
        f"unix:{d / 'gdb'},server=on,wait=off",
    ]
    q = subprocess.Popen([*base, "-S"] if a.addr else base, stderr=subprocess.DEVNULL)
    try:
        uart = d / "uart0"
        if a.addr:
            pt, end, buf = (int(x, 16) for x in a.addr.split(","))
        else:  # the guest runs free until it prints the addresses; attaching halts it
            while not (m := re.search(rb"ADDR (\w+) (\w+) (\w+)", _read(uart))):
                time.sleep(0.02)
            pt, end, buf = (int(x, 16) for x in m.groups())
        while not (d / "gdb").exists():
            time.sleep(0.01)
        g = Gdb(d / "gdb")
        g.cmd(b"?")
        assert g.cmd(b"Z1,%x,3" % pt) == b"OK"
        ms, waits = [], []
        t0 = time.monotonic()
        for i in range(a.steps):
            w = time.monotonic()
            assert g.cmd(b"c").startswith(b"T05")
            waits.append(time.monotonic() - w)
            ms.append(int.from_bytes(bytes.fromhex(g.cmd(b"m%x,4" % (buf + 4)).decode()), "little"))
            assert g.cmd(b"M%x,4:%s" % (buf, le32(i * 7))) == b"OK"
            assert g.cmd(b"P0=%s" % le32(end)) == b"OK"  # register 0 is pc on xtensa
        wall = time.monotonic() - t0
        g.cmd(b"z1,%x,3" % pt)
        g.sock.sendall(b"$c#63")
        time.sleep(1)
        exact = ms == list(range(ms[0], ms[0] + a.sync_ms * a.steps, a.sync_ms))
        sim_s = a.sync_ms * a.steps / 1000
        print(f"steps={a.steps} sync_ms={a.sync_ms} shift={a.shift} one step per sync: {exact}")
        print(f"wall={wall:.2f}s simulated={sim_s:.2f}s speed={sim_s / wall:.3f}x real time")
        print(f"continue: median {statistics.median(waits) * 1000:.2f} ms")
        lines = [x for x in _read(uart).decode(errors="replace").splitlines() if x.startswith("T ")]
        print("checksum lines:", " | ".join(lines[:6]))
    finally:
        q.kill()
        shutil.rmtree(d, ignore_errors=True)


def _read(p: Path) -> bytes:
    return p.read_bytes() if p.exists() else b""


if __name__ == "__main__":
    main()
