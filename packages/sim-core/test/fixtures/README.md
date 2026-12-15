# Firmware fixtures

Each `.ino` here has a matching `.hex` compiled by the real toolchain. Tests run the `.hex`
files, so they exercise exactly what learners' sketches will produce.

To rebuild after changing a sketch, start the compiler (`docker compose up`) and run:

```bash
scripts/build-fixtures.sh
```

Commit the `.ino` and `.hex` together.
