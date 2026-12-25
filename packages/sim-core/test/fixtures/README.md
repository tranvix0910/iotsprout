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

Device models on other boards (`src/runtime/modelRunners.test.ts`): `pico/dht22`, `pico/ds1307`
(Wire on GP4/GP5) and `pico/ili9341` (SPI0) on the Pico; `attiny85/hcsr04` and
`attiny85/neopixel` on the Franzininho. `apps/web/e2e/device-models.spec.ts` also runs them and
the Uno model sketches in the browser.

Batch 2 catalog sketches (`stepper`, `led_ring`, `rotary_dialer`, `pir`, `gas_sensor`) drive
the models in `src/devices/` (stepper, NeoPixel ring, rotary dialer, PIR, MQ-2); `stepper` uses
the Stepper library and `led_ring` uses Adafruit NeoPixel.

Batch 4 sensor sketches drive the models in `src/devices/sensors.test.ts`: `mpu6050` (Adafruit
MPU6050), `hx711` (HX711 by Rob Tillaart), `heartbeat` (PulseSensor Playground), and the plain
`sensor_module` (flame) and `sound` sketches.

`shift595` sends two 16-bit values through two cascaded 74HC595 chips with `shiftOut`; it drives
the logic engine in `packages/circuit/src/logic/shift595.e2e.test.ts`.

Module sketches (T14.3) drive the models in `src/devices/`: `epaper` sends raw SSD1680 commands
and Adafruit GFX bands to a 2.9" e-paper (`epaper.test.ts`). `bmp280` and `bmp280_spi`
(Adafruit BMP280 Library, I2C and SPI), `photodiode`, `gps` (NMEA on Serial) and `ds3231`
(RTClib) drive `bmp280.test.ts` and `sensors2.test.ts`. `a4988` (STEP/DIR/ENABLE pulses) and `l293d`
(PWM on EN1) drive `drivers.test.ts`.

Sensors 2: `dht11` (DHT sensor library), `ds18b20` (OneWire and DallasTemperature, two sensors
on D2), `ttp223` and `line_sensor` drive the models in `src/devices/sensors3.test.ts`; the soil
moisture sensor uses `analog_read`.

Display and RFID sketches (`max7219`, `tm1637`, `mfrc522`) use LedControl, TM1637Display and
MFRC522 and drive the models in `src/devices/displays.test.ts`.

`uln2003` turns a 28BYJ-48 on a ULN2003 board (IN1–IN4 on D8–D11) one output turn forward with
the Stepper library's full steps (2048) and one turn back with half steps (4096); it drives
`motors.test.ts`. `l298n` ramps motor A of an L298N (ENA D9, IN1 D8, IN2 D7) and runs motor B
(IN3 D5, IN4 D4) the other way; `motors.test.ts` checks it with DC motors on the outputs.

Robot actuator sketches (T15.2): `tb6612` (two motors forward and backward on PWM, short brake,
standby), `pca9685` (raw register writes over Wire: 50 Hz, two servo pulses, full on),
`servo_steps` (Servo.h 0°, 90°, 180°) and `esc` (Servo.h `writeMicroseconds`: arm at 1000 µs,
half, full) drive `src/devices/actuators.test.ts` and, with `l298n`, `l293d`, `a4988` and
`uln2003`, the sketch-to-3D-world tests in `packages/world/src/actuators/bridge.test.ts`.

Robot sensor sketches (Phase 15, T15.26) drive the models in `src/devices/robotSensors.test.ts`:
`vl53l0x` and `vl53l1x` (Pololu libraries), `qmc5883l` and `hmc5883l` (raw Wire registers),
`ms5837` (Blue Robotics MS5837), `ina219` and `tcs34725` (Adafruit), `robot_inputs` (IR obstacle,
limit switch, encoder, QTR-8RC timing), `rc_ppm` (interrupt-timed PPM), `wind` (vane and
anemometer), and on the Mega `mega/rc_sbus` (SBUS on Serial1 at 100000 8E2) and `mega/lidar`
(RPLIDAR A1 on Serial1). `sonar_cm` and `mpu_tilt` drive the sandbox bridge tests in
`packages/world/src/sensors/bridge.test.ts` (T15.3).

Pico sketches that use PIO: `pico/neopixel` (Adafruit NeoPixel) drives `modelRunners.test.ts` and
`pico/servo_tone` (Servo and `tone()`) drives `rp2040/PicoRunner.test.ts`.
