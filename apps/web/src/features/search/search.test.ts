import { describe, expect, it } from "vitest";
import { loadCatalog } from "../lessons/catalog";
import { buildIndex, searchIndex, words } from "./search";

const index = buildIndex(loadCatalog());
const top = (q: string, n = 3) => searchIndex(index, q, n);

/** 20 sample queries: some result in the top three must match (kind and title). */
const SAMPLES: [string, string, RegExp][] = [
  ["servo", "lesson", /^Servo$/],
  ["button", "lesson", /^Push button$/],
  ["lcd", "part", /LCD 16x2/],
  ["traffic light", "lesson", /traffic light/i],
  ["blink", "lesson", /^Blink$/],
  ["led", "part", /^LED$/],
  ["potentiometer", "lesson", /^Potentiometer$/],
  ["buzzer", "lesson", /Buzzer melody/],
  ["melody", "example", /Buzzer melody/],
  ["serial monitor", "lesson", /Serial monitor/],
  ["light sensor", "lesson", /Light sensor/],
  ["photoresistor", "part", /Photoresistor/],
  ["pwm", "lesson", /Fade with PWM/],
  ["fade", "example", /^Fade$/],
  ["oled", "part", /OLED/],
  ["ultrasonic", "part", /HC-SR04/],
  ["temperature", "part", /DHT22|NTC/],
  ["neopixel", "part", /NeoPixel/],
  ["stepper", "part", /Stepper/i],
  ["arduino basics", "course", /Arduino Basics/],
];

describe("site search", () => {
  it.each(SAMPLES)("%s finds a %s like %s", (q, kind, title) => {
    const hits = top(q);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.kind === kind && title.test(h.title))).toBe(true);
  });

  it("matches whole words from their start, not inside other words", () => {
    expect(words("LCD 16x2 (I2C)")).toEqual(["lcd", "16x2", "i2c"]);
    expect(top("needled", 20)).toEqual([]);
    expect(top("   ", 20)).toEqual([]);
  });

  it("links every result to a page on the site", () => {
    for (const q of SAMPLES.map((s) => s[0]))
      for (const h of searchIndex(index, q, 20)) expect(h.href).toMatch(/^\/(courses|playground)/);
  });
});
