import { describe, expect, it } from "vitest";
import { knownContentPath } from "./proxy";

describe("knownContentPath", () => {
  it("accepts real courses, lessons, legal pages and course images", () => {
    for (const p of [
      "/courses/arduino-basics",
      "/courses/arduino-basics/01-blink",
      "/courses/arduino-basics/opengraph-image",
      "/courses/iot-with-mqtt/05-smart-garden",
      "/legal/privacy",
      "/legal/terms",
      "/legal/third-party-notices",
    ])
      expect(knownContentPath(p), p).toBe(true);
  });

  it("rejects unknown courses, lessons and legal pages", () => {
    for (const p of [
      "/courses/nope",
      "/courses/arduino-basics/99-nope",
      "/courses/iot-with-mqtt/01-blink", // a lesson of another course
      "/legal/nope",
      "/legal/privacy/extra",
      "/courses/",
    ])
      expect(knownContentPath(p), p).toBe(false);
  });
});
