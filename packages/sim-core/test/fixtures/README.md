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

The device sketches (`lcd_i2c`, `oled`, `dht22`, `neopixel`, `hcsr04`) use the libraries in
`services/compiler/libraries.txt` and drive the models in `src/devices/`.

The catalog sketches (`seven_segment`, `ntc`, `keypad`) drive catalog parts through the circuit
resolver in `packages/circuit/src/catalog.e2e.test.ts`; `keypad` uses the Keypad library.

The catalog model sketches (`sevseg_cc`, `sevseg_ca`, `lcd_parallel`, `lcd2004_parallel`,
`lcd2004_i2c`, `ili9341`, `neopixel_matrix`, `rotary_encoder`) drive the models in
`src/devices/` (see `catalog.test.ts`) and, through `modelBindings`, the circuit-side glue in
`packages/circuit/src/models.e2e.test.ts`. They use SevSeg, LiquidCrystal, LiquidCrystal I2C,
Adafruit ILI9341 and Adafruit NeoPixel.

Batch 1 catalog sketches: `ir_receiver` (IRremote), `ds1307` (RTClib), `microsd` (SdFat) drive
the models in `src/devices/catalog1.test.ts`. `attiny85/` holds Franzininho sketches built for
`ATTinyCore:avr:attinyx5:chip=85,clock=16pll` and run with `Attiny85Runner`.

Batch 2 catalog sketches (`stepper`, `led_ring`, `rotary_dialer`, `pir`, `gas_sensor`) drive
the models in `src/devices/` (stepper, NeoPixel ring, rotary dialer, PIR, MQ-2); `stepper` uses
the Stepper library and `led_ring` uses Adafruit NeoPixel.

Batch 4 sensor sketches drive the models in `src/devices/sensors.test.ts`: `mpu6050` (Adafruit
MPU6050), `hx711` (HX711 by Rob Tillaart), `heartbeat` (PulseSensor Playground), and the plain
`sensor_module` (flame) and `sound` sketches.

Phase 14 sketches drive the models in `src/devices/`: `bmp280` (Adafruit BMP280), `ds3231`
(RTClib), `gps_neo6m` (TinyGPSPlus over SoftwareSerial), and the plain `a4988` and `l293d`
sketches. The e-paper sketches `pico/epd_*` use Adafruit EPD on the Pico, because the panels'
frame buffers (5 KB to 134 KB) do not fit in the Uno's 2 KB of RAM.
