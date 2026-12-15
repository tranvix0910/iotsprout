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

The catalog model sketches (`stepper`, `led_ring`, `rotary_dialer`, `pir`, `gas_sensor`) drive
the models in `src/devices/` (stepper, NeoPixel ring, rotary dialer, PIR, MQ-2); `stepper` uses
the Stepper library and `led_ring` uses Adafruit NeoPixel.
