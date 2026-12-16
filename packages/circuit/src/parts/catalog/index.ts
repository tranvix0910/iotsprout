// Parts for every other @wokwi/elements component, grouped by palette section.
import { esp32DevkitV1, franzininho, nanoRp2040Connect } from "./boards";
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
import { stepperMotor, biaxialStepper } from "./motors";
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

export { ntcRatio } from "./sensors";
