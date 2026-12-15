# Firmware fixtures

Each `.ino` here has a matching `.hex` compiled by the real toolchain. Tests run the `.hex`
files, so they exercise exactly what learners' sketches will produce.

- `*.ino` → Arduino Uno; `nano/` → Arduino Nano; `mega/` → Arduino Mega 2560.
- `pico/*.ino` → Raspberry Pi Pico (Arduino-Pico core); these compile to `.bin` flash images.

To rebuild after changing a sketch, start the compiler (`docker compose up`) and run:

```bash
scripts/build-fixtures.sh
```

Commit the `.ino` and `.hex` together.
