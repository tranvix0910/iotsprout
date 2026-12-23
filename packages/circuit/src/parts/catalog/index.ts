// Parts for every other @wokwi/elements component, grouped by palette section.
import { esp32DevkitV1, franzininho, nanoRp2040Connect } from "./boards";
import { arduinoMicro, arduinoProMini, esp32C3DevkitM1, esp32S3DevkitC1 } from "./devBoards";
import { irReceiver, irRemote, ds1307, microsdCard } from "./communication";
import {
  sevenSegment,
  sevenSegmentCc,
  sevenSegment4,
  sevenSegment4Cc,
  lcd1602Parallel,
  lcd2004Parallel,
  lcd2004I2c,
  ili9341,
  neopixelMatrix,
} from "./displays";
import {
  pushbutton6mm,
  dipSwitch8,
  slidePotentiometer,
  analogJoystick,
  rotaryEncoder,
  keypad4x4,
  keypad4x3,
  rotaryDialer,
} from "./input";
import { a4988 } from "./a4988";
import { esc, pca9685, tb6612 } from "./actuators";
import { bmp280 } from "./bmp280";
import { dcMotor, l298n, uln2003Stepper } from "./dcMotors";
import { ds3231 } from "./ds3231";
import {
  epaper154,
  epaper213,
  epaper213Bwr,
  epaper290,
  epaper290Bwr,
  epaper420,
  epaper565,
  epaper750,
} from "./epaper";
import { gpsNeo6m } from "./gps";
import { l293d } from "./l293d";
import { max7219Matrix, max7219Matrix4 } from "./max7219";
import { mfrc522 } from "./mfrc522";
import { tm1637 } from "./tm1637";
import { photodiodeModule } from "./photodiode";
import { ROBOT_SENSORS } from "./robotSensors";
import { dht11, ds18b20, lineSensor, lineSensor5, soilMoisture, ttp223 } from "./sensorModules";
import { relayModule1, relayModule2 } from "./relayModule";
import { stepperMotor, biaxialStepper } from "./motors";
import { ssd1306I2c } from "./oledI2c";
import { ledBarGraph, ledRing, relay } from "./output";
import {
  tiltSwitch,
  ntcTemperature,
  pirMotion,
  gasSensor,
  flameSensor,
  bigSoundSensor,
  smallSoundSensor,
  heartBeatSensor,
  mpu6050,
  hx711,
} from "./sensors";

export const CATALOG = [
  nanoRp2040Connect,
  franzininho,
  esp32DevkitV1,
  arduinoMicro,
  arduinoProMini,
  esp32S3DevkitC1,
  esp32C3DevkitM1,
  irReceiver,
  irRemote,
  ds1307,
  microsdCard,
  sevenSegment,
  sevenSegmentCc,
  sevenSegment4,
  sevenSegment4Cc,
  lcd1602Parallel,
  lcd2004Parallel,
  lcd2004I2c,
  ili9341,
  neopixelMatrix,
  pushbutton6mm,
  dipSwitch8,
  slidePotentiometer,
  analogJoystick,
  rotaryEncoder,
  keypad4x4,
  keypad4x3,
  rotaryDialer,
  stepperMotor,
  biaxialStepper,
  ledBarGraph,
  ledRing,
  relay,
  tiltSwitch,
  ntcTemperature,
  pirMotion,
  gasSensor,
  flameSensor,
  bigSoundSensor,
  smallSoundSensor,
  heartBeatSensor,
  mpu6050,
  hx711,
];

/** Modules IoTSprout draws itself (`iotsprout-*` elements with a `draw`), by palette group. */
export const MODULES = [
  epaper154,
  epaper213,
  epaper290,
  epaper213Bwr,
  epaper290Bwr,
  epaper420,
  epaper565,
  epaper750,
  ssd1306I2c,
  bmp280,
  photodiodeModule,
  dht11,
  ds18b20,
  soilMoisture,
  ttp223,
  lineSensor,
  lineSensor5,
  gpsNeo6m,
  ds3231,
  relayModule1,
  relayModule2,
  a4988,
  l293d,
  max7219Matrix,
  max7219Matrix4,
  tm1637,
  mfrc522,
  dcMotor,
  l298n,
  uln2003Stepper,
  tb6612,
  pca9685,
  esc,
  ...ROBOT_SENSORS,
];

export { ntcRatio } from "./sensors";
export { relayModuleOn } from "./relayModule";
