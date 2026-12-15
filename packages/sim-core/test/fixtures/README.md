# Firmware fixtures

Each `.ino` here has a matching `.hex` compiled by the real toolchain. Tests run the `.hex`
files, so they exercise exactly what learners' sketches will produce.

To rebuild after changing a sketch, start the compiler (`docker compose up`) and run:

```bash
scripts/build-fixtures.sh
```

Commit the `.ino` and `.hex` together.

The device sketches (`lcd_i2c`, `oled`, `dht22`, `neopixel`, `hcsr04`) use the libraries in
`services/compiler/libraries.txt` and drive the models in `src/devices/`.

The catalog sketches (`seven_segment`, `ntc`, `keypad`) drive catalog parts through the circuit
resolver in `packages/circuit/src/catalog.e2e.test.ts`; `keypad` uses the Keypad library.

The catalog model sketches (`sevseg_cc`, `sevseg_ca`, `lcd_parallel`, `lcd2004_parallel`,
`lcd2004_i2c`, `ili9341`, `neopixel_matrix`, `rotary_encoder`) drive the models in
`src/devices/` (see `catalog.test.ts`) and, through `modelBindings`, the circuit-side glue in
`packages/circuit/src/models.e2e.test.ts`. They use SevSeg, LiquidCrystal, LiquidCrystal I2C,
Adafruit ILI9341 and Adafruit NeoPixel.
