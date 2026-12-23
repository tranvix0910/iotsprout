import { checkCircuit, Project } from "@iotsprout/circuit";
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";

describe("starter examples", () => {
  it("has the 8 beginner examples and one per device family", () => {
    expect(EXAMPLES.map((e) => e.title)).toEqual([
      "Blink",
      "Button",
      "Fade",
      "Serial",
      "Potentiometer",
      "Servo",
      "Buzzer melody",
      "Traffic light",
      "LCD (I2C)",
      "OLED display",
      "Keypad",
      "IR remote",
      "Temperature and humidity",
      "Ultrasonic distance",
      "NeoPixel ring",
      "Stepper motor",
      "Pico blink (RP2040)",
      "E-paper display",
      'E-paper 2.13" black/white/red',
      'E-paper 2.9" black/white/red',
      'E-paper 4.2"',
      'E-paper 5.65" seven-colour',
      'E-paper 7.5"',
      "OLED (4-pin I2C)",
      "Pressure sensor (BMP280)",
      "Photodiode light sensor",
      "Temperature and humidity (DHT11)",
      "1-Wire thermometer (DS18B20)",
      "Soil moisture sensor",
      "Touch sensor (TTP223)",
      "Line tracking sensor",
      "GPS (NEO-6M)",
      "Real-time clock (DS3231)",
      "Stepper driver (A4988)",
      "DC motor driver (L293D)",
      "DC motor",
      "Dual motor driver (L298N)",
      "28BYJ-48 geared motor (ULN2003)",
      "Relay module",
      "LED matrix (MAX7219)",
      "LED matrix 4-in-1 (MAX7219)",
      "4-digit display (TM1637)",
      "RFID reader (RC522)",
      "Robot motor driver (TB6612FNG)",
      "16-channel servo driver (PCA9685)",
      "Brushless motor and ESC",
      "Laser distance (VL53L0X)",
      "Long-range laser distance (VL53L1X)",
      "Compass (QMC5883L)",
      "Compass (HMC5883L)",
      "Depth sensor (MS5837)",
      "Battery monitor (INA219)",
      "Colour sensor (TCS34725)",
      "Robot inputs: obstacle, bumper, encoder, line array",
      "RC receiver (PPM)",
      "RC receiver (SBUS, Mega)",
      "Wind vane and anemometer",
      "360° lidar (RPLIDAR A1, Mega)",
    ]);
  });

  it.each(EXAMPLES.map((e) => [e.id, e] as const))(
    "%s is a valid circuit with code and no warnings",
    (_, e) => {
      expect(() => Project.parse(e.project)).not.toThrow();
      expect(checkCircuit(e.project)).toEqual([]);
      expect(e.project.code).toMatch(/void setup\(\)/);
      expect(e.project.code).toMatch(/void loop\(\)/);
    },
  );
});
