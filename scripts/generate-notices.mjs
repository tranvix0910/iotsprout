#!/usr/bin/env node
// Writes content/legal/third-party-notices.md from the installed production npm packages and
// the Arduino cores and libraries the compiler image installs.
//   node scripts/generate-notices.mjs          write the file
//   node scripts/generate-notices.mjs --check  fail if the committed file is out of date
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
export const OUTPUT = "content/legal/third-party-notices.md";
const LIBRARIES_TXT = "services/compiler/libraries.txt";
const DOCKERFILE = "services/compiler/Dockerfile";
// The ESP32 compiler is a separate image; its core is compiled into learners' ESP32 firmware.
const DOCKERFILE_ESP32 = "services/compiler/Dockerfile.esp32";
const TEXTS_DIR = "scripts/notices";

// Facts that libraries.txt and the Dockerfile do not carry. Each entry was checked against the
// files inside the built compiler image. A library or core missing here fails the script, so
// adding one to the image forces someone to look up its license. `texts` name files in
// scripts/notices/, copied verbatim from the image (avr-libc: its upstream LICENSE at 2.0.0).
export const ARDUINO_LIBRARIES = {
  Servo: {
    license: "LGPL-2.1-or-later",
    copyright: "Copyright (c) 2009 Michael Margolis",
    source: "https://github.com/arduino-libraries/Servo",
    texts: ["LGPL-2.1.txt"],
  },
  "LiquidCrystal I2C": {
    license: "No license published by the author",
    copyright: "Frank de Brabander (author in library.properties); based on work by DFRobot",
    source: "https://github.com/marcoschwartz/LiquidCrystal_I2C",
    texts: [],
  },
  "DHT sensor library": {
    license: "MIT",
    copyright: "Copyright (c) 2020 Adafruit Industries",
    source: "https://github.com/adafruit/DHT-sensor-library",
    texts: ["DHT-sensor-library.txt"],
  },
  "Adafruit Unified Sensor": {
    license: "Apache-2.0",
    copyright: "Copyright (C) 2008 The Android Open Source Project; Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_Sensor",
    texts: ["Apache-2.0.txt"],
    dependencyOf: "DHT sensor library",
  },
  "Adafruit NeoPixel": {
    license: "LGPL-3.0-or-later",
    copyright: "Phil Burgess for Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_NeoPixel",
    // LGPL-3.0 is a set of extra permissions on top of GPL-3.0, so both texts must travel.
    texts: ["LGPL-3.0.txt", "GPL-3.0.txt"],
  },
  "Adafruit SSD1306": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2012, Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_SSD1306",
    texts: ["Adafruit-SSD1306.txt"],
  },
  "Adafruit GFX Library": {
    license: "BSD-2-Clause",
    copyright: "Copyright (c) 2012 Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit-GFX-Library",
    texts: ["Adafruit-GFX-Library.txt"],
    dependencyOf: "Adafruit SSD1306",
  },
  "Adafruit BusIO": {
    license: "MIT",
    copyright: "Copyright (c) 2017 Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_BusIO",
    texts: ["Adafruit-BusIO.txt"],
    dependencyOf: "Adafruit SSD1306",
  },
  Keypad: {
    license: "LGPL-2.1",
    copyright: "Mark Stanley, Alexander Brevig (header of src/Keypad.cpp)",
    source: "https://github.com/Chris--A/Keypad",
    // The library ships a GPL-3.0 LICENSE file, but every source file says LGPL-2.1; both
    // texts travel so the notice matches what is in the image.
    texts: ["LGPL-2.1.txt", "GPL-3.0.txt"],
  },
  SevSeg: {
    license: "MIT",
    copyright: "Copyright (c) 2020 Dean Reading",
    source: "https://github.com/DeanIsMe/SevSeg",
    texts: ["SevSeg.txt"],
  },
  LiquidCrystal: {
    license: "LGPL-2.1-or-later",
    copyright:
      "Copyright (C) 2006-2008 Hans-Christoph Steiner; Copyright (c) 2010 Arduino LLC (README.adoc)",
    source: "https://github.com/arduino-libraries/LiquidCrystal",
    texts: ["LGPL-2.1.txt"],
  },
  "Adafruit ILI9341": {
    license: "MIT",
    copyright: "Limor Fried/Ladyada for Adafruit Industries (README.md; no license file)",
    source: "https://github.com/adafruit/Adafruit_ILI9341",
    texts: [],
  },
  "Adafruit STMPE610": {
    license: "MIT",
    copyright: "Copyright (c) 2018 Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_STMPE610",
    texts: ["Adafruit-STMPE610.txt"],
    dependencyOf: "Adafruit ILI9341",
  },
  "Adafruit TouchScreen": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2019 Limor Fried for Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_TouchScreen",
    texts: ["Adafruit-TouchScreen.txt"],
    dependencyOf: "Adafruit ILI9341",
  },
  "Adafruit TSC2007": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2022 Limor Fried (Adafruit Industries)",
    source: "https://github.com/adafruit/Adafruit_TSC2007",
    texts: ["Adafruit-TSC2007.txt"],
    dependencyOf: "Adafruit ILI9341",
  },
  "Adafruit SH110X": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2012, Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_SH110X",
    texts: ["Adafruit-SH110X.txt"],
    dependencyOf: "Adafruit TSC2007",
  },
  IRremote: {
    license: "MIT",
    copyright:
      "(c) Copyright 2009 Ken Shirriff; (c) Copyright 2016 Rafi Khan; (c) Copyright 2020-2022 Armin Joachimsmeyer et al.",
    source: "https://github.com/Arduino-IRremote/Arduino-IRremote",
    texts: ["IRremote.txt"],
  },
  RTClib: {
    license: "MIT",
    copyright: "Copyright (c) 2019 Adafruit Industries",
    source: "https://github.com/adafruit/RTClib",
    texts: ["RTClib.txt"],
  },
  SdFat: {
    license: "MIT",
    copyright: "Copyright (c) 2011..2020 Bill Greiman",
    source: "https://github.com/greiman/SdFat",
    texts: ["SdFat.txt"],
  },
  Stepper: {
    license: "LGPL-2.1-or-later",
    copyright: "Tom Igoe, Sebastian Gassner, David Mellis and others (header of src/Stepper.cpp)",
    source: "https://github.com/arduino-libraries/Stepper",
    texts: ["LGPL-2.1.txt"],
  },
  "Adafruit MPU6050": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2019 Bryan Siepert for Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_MPU6050",
    texts: ["Adafruit-MPU6050.txt"],
  },
  HX711: {
    license: "MIT",
    copyright: "Copyright (c) 2019-2026 Rob Tillaart; Copyright (c) 2018 Bogdan Necula",
    source: "https://github.com/RobTillaart/HX711",
    texts: ["HX711.txt"],
  },
  "Adafruit BMP280 Library": {
    license: "MIT",
    copyright: "Copyright (c) Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_BMP280_Library",
    texts: ["Adafruit-BMP280.txt"],
  },
  VL53L0X: {
    license: "MIT AND BSD-3-Clause",
    copyright: "Copyright (c) 2017-2022 Pololu Corporation; Copyright (c) 2016 STMicroelectronics",
    source: "https://github.com/pololu/vl53l0x-arduino",
    texts: ["VL53L0X.txt"],
  },
  VL53L1X: {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2017 STMicroelectronics; Copyright (c) 2018-2022 Pololu Corporation",
    source: "https://github.com/pololu/vl53l1x-arduino",
    texts: ["VL53L1X.txt"],
  },
  "BlueRobotics MS5837 Library": {
    license: "MIT",
    copyright: "Copyright (c) 2015 BlueRobotics",
    source: "https://github.com/bluerobotics/BlueRobotics_MS5837_Library",
    texts: ["MS5837.txt"],
  },
  "Adafruit INA219": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2012, Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_INA219",
    texts: ["Adafruit-INA219.txt"],
  },
  "Adafruit TCS34725": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2012, Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_TCS34725",
    texts: ["Adafruit-TCS34725.txt"],
  },
  OneWire: {
    license: "MIT",
    copyright: "Copyright (c) 2007, Jim Studt; Copyright (C) 2000 Dallas Semiconductor Corporation",
    source: "https://github.com/PaulStoffregen/OneWire",
    texts: ["OneWire.txt"],
  },
  DallasTemperature: {
    license: "MIT",
    copyright: "Copyright (c) 2024 Miles Burton",
    source: "https://github.com/milesburton/Arduino-Temperature-Control-Library",
    texts: ["DallasTemperature.txt"],
  },
  "PulseSensor Playground": {
    license: "MIT",
    copyright: "Copyright (c) 2015-2024 World Famous Electroncs LLC, Brooklyn, New York.",
    source: "https://github.com/WorldFamousElectronics/PulseSensorPlayground",
    texts: ["PulseSensor-Playground.txt"],
  },
  LedControl: {
    license: "MIT",
    copyright: "Copyright (c) 2007-2015 Eberhard Fahle",
    source: "https://github.com/wayoda/LedControl",
    texts: ["LedControl.txt"],
  },
  TM1637: {
    license: "LGPL-2.1-or-later",
    copyright: "Avishay Orpaz (header of TM1637Display.h)",
    source: "https://github.com/avishorp/TM1637",
    // The sources say LGPL-2.1-or-later; the LICENSE file is LGPL-3.0, so its texts travel too.
    texts: ["LGPL-2.1.txt", "LGPL-3.0.txt", "GPL-3.0.txt"],
  },
  MFRC522: {
    license: "Unlicense",
    copyright: "GithubCommunity (library.properties); public domain dedication",
    source: "https://github.com/miguelbalboa/rfid",
    texts: ["MFRC522.txt"],
  },
};

export const ARDUINO_CORES = {
  "arduino:avr": {
    name: "Arduino AVR Boards core (includes Wire, SPI, SoftwareSerial, EEPROM, HID)",
    license: "LGPL-2.1-or-later (HID: ISC-style; SPI: GPL-2.0 or LGPL-2.1)",
    copyright:
      "Copyright (c) 2005-2013 Arduino Team, David A. Mellis, Nicholas Zambetti and others",
    source: "https://github.com/arduino/ArduinoCore-avr",
    texts: ["LGPL-2.1.txt"],
    toolchain: [
      {
        name: "avr-libc (C library linked into firmware)",
        license: "BSD-3-Clause",
        copyright: "Copyright (c) 2002-2007 Marek Michalkiewicz, Joerg Wunsch and others",
        source: "https://github.com/avrdudes/avr-libc",
        texts: ["avr-libc.txt"],
      },
      {
        name: "avr-gcc and libgcc (compiler and its runtime library)",
        license: "GPL-3.0-or-later WITH GCC-exception-3.1",
        copyright: "Copyright (C) 2017 Free Software Foundation, Inc.",
        source: "https://gcc.gnu.org",
        // The GCC Runtime Library Exception puts no conditions on firmware that links libgcc.
        texts: [],
      },
    ],
  },
  "ATTinyCore:avr": {
    name: "ATTinyCore (ATtiny85 for the Franzininho board)",
    license: "LGPL-2.1",
    copyright:
      "Spence Konde and contributors; based on Arduino core code by David A. Mellis and others",
    source: "https://github.com/SpenceKonde/ATTinyCore",
    texts: ["LGPL-2.1.txt"],
    // It compiles with the arduino:avr toolchain (avr-gcc, avr-libc) listed above.
    toolchain: [],
  },
  "esp32:esp32": {
    name: "Arduino core for the ESP32 (arduino-esp32, by Espressif)",
    license: "LGPL-2.1-or-later",
    copyright: "Copyright (c) 2015-2025 Espressif Systems (Shanghai) Co., Ltd. and contributors",
    source: "https://github.com/espressif/arduino-esp32",
    texts: ["LGPL-2.1.txt"],
    toolchain: [
      {
        name: "ESP-IDF libraries (prebuilt, linked into ESP32 firmware)",
        license: "Apache-2.0 (some components MIT, BSD-3-Clause or ISC)",
        copyright: "Copyright 2015-2025 Espressif Systems (Shanghai) Co., Ltd.",
        source: "https://github.com/espressif/esp-idf",
        texts: ["Apache-2.0.txt"],
      },
      {
        name: "Xtensa and RISC-V gcc, libgcc and newlib (Espressif crosstool-NG)",
        license: "GPL-3.0-or-later WITH GCC-exception-3.1; newlib: BSD-style",
        copyright: "Free Software Foundation, Inc.; Red Hat, Inc. and newlib contributors",
        source: "https://github.com/espressif/crosstool-NG",
        texts: [],
      },
    ],
  },
  "rp2040:rp2040": {
    name: "Arduino-Pico core for the Raspberry Pi Pico",
    license: "LGPL-2.1",
    copyright: "Copyright (c) 2021 Earle F. Philhower, III and contributors",
    source: "https://github.com/earlephilhower/arduino-pico",
    texts: ["LGPL-2.1.txt"],
    toolchain: [
      {
        name: "Raspberry Pi Pico SDK (linked into firmware)",
        license: "BSD-3-Clause",
        copyright: "Copyright 2020 (c) 2020 Raspberry Pi (Trading) Ltd.",
        source: "https://github.com/raspberrypi/pico-sdk",
        texts: ["pico-sdk.txt"],
      },
      {
        name: "arm-none-eabi gcc, libgcc and newlib (pico-quick-toolchain)",
        license: "GPL-3.0-or-later WITH GCC-exception-3.1; newlib: BSD-style",
        copyright: "Free Software Foundation, Inc.; Red Hat, Inc. and newlib contributors",
        source: "https://github.com/earlephilhower/pico-quick-toolchain",
        texts: [],
      },
    ],
  },
};

const ARDUINO_CLI = {
  license: "GPL-3.0",
  copyright: "Copyright ARDUINO SA",
  source: "https://github.com/arduino/arduino-cli",
};

// ---------- npm ----------

const LICENSE_FILE = /^(licen[sc]e|copying|unlicense)([.-].*)?$/i;
const NOTICE_FILE = /^notice([.-].*)?$/i;

/** True for lines like "Copyright (c) 2020 Jane", "(c) Jane", "MIT License & © Jane". */
export function isCopyrightLine(line) {
  const s = line.replace(/^[\s*#/;!-]+/, "").trim();
  if (!s || s.length > 200) return false;
  if (/copyright\s+(notice|holder|owner|license|statement|and\b|\[|\{)/i.test(s)) return false;
  if (/\b(holders?|owner) and contributors\b/i.test(s)) return false;
  // Apache-2.0 section 4 has a list item "(c) You must retain ..."; it is not a holder.
  if (/^\(c\)\s+you\b/i.test(s)) return false;
  // Case-sensitive so prose like "copyright in it." and a bare "Copyright" heading are skipped.
  return /^(Copyright|COPYRIGHT)\s+\S|^\([cC]\)\s|^©/.test(s) || /^.{0,40}©\s*\S/.test(s);
}

export const copyrightLines = (text) => [
  ...new Set(
    text
      .split(/\r?\n/)
      .filter(isCopyrightLine)
      .map((l) => l.replace(/^[\s*#/;!-]+/, "").trim()),
  ),
];

/** License text with copyright lines removed, so packages that share a license share one text. */
export const licenseBody = (text) =>
  text
    .split(/\r?\n/)
    .filter((l) => !isCopyrightLine(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s*\n/, "")
    .trimEnd();

const bodyKey = (body) => body.replace(/\s+/g, " ").trim().toLowerCase();

/** Platform builds (sharp-libvips-darwin-arm64, swc-linux-x64-gnu) differ per machine; give
 * them one stable name so the generated file is the same on every OS. */
export function stableName(name, pkg) {
  if (!pkg.os && !pkg.cpu) return name;
  // The OS comes after a "-" (@next/swc-linux-x64-gnu) or is the whole name (@esbuild/linux-x64).
  return name.replace(
    /([-/])(darwin|linux|linuxmusl|win32|freebsd|android|wasm32|openharmony)(-[a-z0-9]+)*$/,
    "$1<platform>",
  );
}

export function sourceUrl(pkg, fallback) {
  let repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (repo) {
    repo = repo
      .replace(/^git\+/, "")
      .replace(/^git:\/\//, "https://")
      .replace(/^git@github\.com:/, "https://github.com/")
      .replace(/^github:/, "https://github.com/")
      .replace(/\.git$/, "");
    if (/^[\w.-]+\/[\w.-]+$/.test(repo)) repo = `https://github.com/${repo}`;
    if (/^https?:\/\//.test(repo)) return repo;
  }
  return pkg.homepage || fallback;
}

const authorName = (a) => (typeof a === "string" ? a.replace(/\s*[<(].*$/, "") : a?.name);

/** Reads one installed package directory into a notice entry. */
export function readPackage(dir, license) {
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const files = readdirSync(dir).sort();
  const read = (re) =>
    files.filter((f) => re.test(f)).map((f) => readFileSync(path.join(dir, f), "utf8"));
  const licenseTexts = read(LICENSE_FILE);
  const notices = read(NOTICE_FILE);
  const copyright = [...licenseTexts, ...notices].flatMap(copyrightLines);
  const author = authorName(pkg.author);
  return {
    name: stableName(pkg.name, pkg),
    // Only kept for packages limited to some OSes that stableName cannot rename.
    os: stableName(pkg.name, pkg) === pkg.name && Array.isArray(pkg.os) ? pkg.os : undefined,
    version: pkg.version,
    license,
    copyright: copyright.length ? [...new Set(copyright)] : author ? [author] : [],
    source: sourceUrl(pkg, `https://www.npmjs.com/package/${pkg.name}`),
    // Apache-2.0 section 4(d): a NOTICE file is passed on whole, not only its copyright lines.
    texts: [...licenseTexts.map(licenseBody), ...notices.map((t) => t.trim())],
  };
}

/** npm's `os` field: allowed names, or `!name` for excluded ones. */
export const runsOnLinux = (os) =>
  !os.includes("!linux") && (os.includes("linux") || os.every((o) => o.startsWith("!")));

/** @param {Record<string, {paths: string[]}[]>} byLicense output of `pnpm licenses list --json` */
export function collectNpm(byLicense, read = readPackage) {
  const entries = new Map();
  for (const [license, pkgs] of Object.entries(byLicense)) {
    for (const p of pkgs) {
      for (const dir of p.paths) {
        const e = read(dir, license);
        // Builds for one OS without an OS in their name (fsevents) exist only on that OS;
        // list what ships on Linux, so the file is the same wherever it is generated.
        if (e.os && !runsOnLinux(e.os)) continue;
        delete e.os;
        const key = `${e.name}@${e.version}`;
        const prev = entries.get(key);
        if (prev) {
          prev.copyright = [...new Set([...prev.copyright, ...e.copyright])];
          prev.texts = [...prev.texts, ...e.texts];
        } else entries.set(key, e);
      }
    }
  }
  return [...entries.values()].sort((a, b) =>
    a.name === b.name ? cmp(a.version, b.version) : cmp(a.name, b.name),
  );
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------- Arduino ----------

/** "Name@version" lines; comments and blank lines skipped. */
export const parseLibraries = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const at = l.lastIndexOf("@");
      return at > 0 ? { name: l.slice(0, at), version: l.slice(at + 1) } : { name: l, version: "" };
    });

export function parseDockerfile(text) {
  const cli = text.match(/^ARG ARDUINO_CLI_VERSION=(\S+)/m)?.[1];
  // Substitute ARG defaults so "core install esp32:esp32@${ESP32_CORE_VERSION}" gets its version.
  const args = Object.fromEntries(
    [...text.matchAll(/^ARG (\w+)=(\S+)/gm)].map((m) => [m[1], m[2]]),
  );
  text = text.replace(/\$\{(\w+)\}/g, (all, name) => args[name] ?? all);
  const cores = [...text.matchAll(/core install ((?:\s*[\w-]+:[\w-]+(?:@[\w.-]+)?)+)/g)]
    .flatMap((m) => m[1].trim().split(/\s+/))
    .map((c) => {
      const [id, version = ""] = c.split("@");
      return { id, version };
    });
  if (!cli) throw new Error(`${DOCKERFILE}: ARG ARDUINO_CLI_VERSION not found`);
  if (!cores.length) throw new Error(`${DOCKERFILE}: no "arduino-cli core install" found`);
  return { cli, cores };
}

const readText = (file) => readFileSync(path.join(ROOT, TEXTS_DIR, file), "utf8").trimEnd();

export function collectArduino(librariesTxt, dockerfile, read = readText, extraDockerfiles = []) {
  const pinned = parseLibraries(librariesTxt);
  const { cli } = parseDockerfile(dockerfile);
  const cores = [dockerfile, ...extraDockerfiles].flatMap((d) => parseDockerfile(d).cores);
  const missing = [
    ...pinned.filter((l) => !ARDUINO_LIBRARIES[l.name]).map((l) => `library "${l.name}"`),
    ...cores.filter((c) => !ARDUINO_CORES[c.id]).map((c) => `core "${c.id}"`),
  ];
  if (missing.length) {
    throw new Error(
      `No license facts for ${missing.join(", ")}. Look them up in the built image and add ` +
        "them to ARDUINO_LIBRARIES / ARDUINO_CORES in scripts/generate-notices.mjs.",
    );
  }
  // Firmware texts are kept verbatim: some (avr-libc) list holders right below a copyright line.
  const withTexts = (m) => ({ ...m, texts: m.texts.map(read) });
  const names = new Set(pinned.map((l) => l.name));
  const libraries = [
    ...pinned.map((l) => ({
      ...withTexts(ARDUINO_LIBRARIES[l.name]),
      name: l.name,
      version: l.version,
    })),
    // Dependencies arduino-cli installs on its own; listed only when their parent is.
    ...Object.entries(ARDUINO_LIBRARIES)
      .filter(([n, m]) => m.dependencyOf && names.has(m.dependencyOf) && !names.has(n))
      .map(([n, m]) => ({ ...withTexts(m), name: n, version: "" })),
  ];
  return {
    cli: { ...ARDUINO_CLI, name: "arduino-cli", version: cli },
    cores: cores.map((c) => {
      const core = ARDUINO_CORES[c.id];
      return {
        ...withTexts(core),
        toolchain: core.toolchain.map(withTexts),
        id: c.id,
        version: c.version,
      };
    }),
    libraries,
  };
}

// ---------- Markdown ----------

// Backslash escapes keep "<email>" and "{" literal in Markdown and in MDX alike.
const cell = (s) =>
  String(s)
    .replace(/[|<>{}]/g, "\\$&")
    .replace(/\r?\n/g, " ");
const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
const fence = (text) => {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const f = "`".repeat(longest + 1);
  return `${f}text\n${text}\n${f}`;
};

export function render(npm, arduino) {
  const version = (v) => v || "latest at image build (not pinned)";
  // One copy of each distinct license text, numbered in order of first use.
  const texts = [];
  const indexOf = new Map();
  const refsOf = (e) =>
    e.texts
      .filter((t) => t.trim())
      .map((t) => {
        const k = bodyKey(t);
        if (!indexOf.has(k)) {
          texts.push({ text: t, license: e.license });
          indexOf.set(k, texts.length);
        }
        return indexOf.get(k);
      });
  const links = (e, none) =>
    [...new Set(refsOf(e))].map((n) => `[${n}](#license-text-${n})`).join(", ") || none;
  const npmLinks = npm.map((e) => links(e, "No license file in the package; see source"));
  const firmware = [
    ...arduino.cores.flatMap((c) => [
      [c.name, version(c.version), c],
      ...c.toolchain.map((t) => [t.name, "installed with the core", t]),
    ]),
    ...arduino.libraries.map((l) => [
      l.dependencyOf ? `${l.name} (needed by ${l.dependencyOf})` : l.name,
      version(l.version),
      l,
    ]),
  ].map(([name, v, e]) => [name, v, e.license, e.copyright, e.source, links(e, "None")]);

  const out = [
    "---",
    'title: "Third-party notices"',
    'description: "Open source software that IoTSprout uses, with licenses and copyright notices."',
    'generatedBy: "scripts/generate-notices.mjs (do not edit by hand; run pnpm notices)"',
    "---",
    "",
    "# Third-party notices",
    "",
    "IoTSprout is built with open source software. This page lists that software, its license and the copyright notice its authors published. We thank everyone who wrote it.",
    "",
    "A **license** is the set of rules the authors chose for using and sharing their work. Most of the software here uses a **permissive** license (MIT, Apache-2.0, BSD, ISC), which lets anyone use it as long as the copyright notice is kept.",
    "",
    "## Part 1: Software in the IoTSprout website",
    "",
    "These npm packages are production dependencies of the IoTSprout code. The list includes every package installed for production, so a few of them are only used while building the site.",
    "",
    "Packages with `<platform>` in the name ship a separate build for each operating system; the same license applies to every build.",
    "",
    row(["Package", "Version", "License", "Copyright", "Source", "License text"]),
    row(["---", "---", "---", "---", "---", "---"]),
    ...npm.map((e, i) =>
      row([
        e.name,
        e.version,
        e.license,
        e.copyright.join("; ") || "Not stated in the package",
        e.source,
        npmLinks[i],
      ]),
    ),
    "",
    "## Part 2: Software in the firmware we compile for you",
    "",
    "When you run a sketch, our compiler turns your sketch into **firmware**: the program file the simulated Arduino runs. The firmware contains your code plus parts of the libraries below. Some of them use the **LGPL** license. It lets you use the library in any program, including one whose code you keep private. In return, anyone you give the firmware to must get the license text and be able to rebuild the firmware with a changed copy of the library, for example because you also give them your sketch. Every library's full source code is available at the link in its row.",
    "",
    row(["Name", "Version", "License", "Copyright", "Source", "License text"]),
    row(["---", "---", "---", "---", "---", "---"]),
    ...firmware.map(row),
    "",
    `The compiler itself is ${arduino.cli.name} ${arduino.cli.version} (${arduino.cli.license}, ${arduino.cli.copyright}, ${arduino.cli.source}). It runs on our server and is not part of your firmware.`,
    "",
    "## License texts",
    "",
    "For npm packages, copyright lines are listed in the tables above and removed from the license texts, so packages that share a license share one copy. NOTICE files and the firmware license texts are shown exactly as published.",
    "",
    ...texts.flatMap((t, i) => [
      `### License text ${i + 1}`,
      "",
      `First used by a package licensed ${t.license}.`,
      "",
      fence(t.text),
      "",
    ]),
  ];
  return out.join("\n").trimEnd() + "\n";
}

export function generate(root = ROOT) {
  const json = execFileSync("pnpm", ["licenses", "list", "--prod", "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  return render(
    collectNpm(JSON.parse(json)),
    collectArduino(
      readFileSync(path.join(root, LIBRARIES_TXT), "utf8"),
      readFileSync(path.join(root, DOCKERFILE), "utf8"),
      readText,
      [readFileSync(path.join(root, DOCKERFILE_ESP32), "utf8")],
    ),
  );
}

if (import.meta.main) {
  const file = path.join(ROOT, OUTPUT);
  const next = generate();
  if (process.argv.includes("--check")) {
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    if (current !== next) {
      console.error(`${OUTPUT} is out of date. Run "pnpm notices" and commit the result.`);
      const [was, now] = [current.split("\n"), next.split("\n")];
      const line = now.findIndex((l, i) => l !== was[i]);
      console.error(`First difference at line ${line + 1}:\n- ${was[line]}\n+ ${now[line]}`);
      process.exit(1);
    }
    console.log(`${OUTPUT} is up to date.`);
  } else {
    writeFileSync(file, next);
    console.log(`Wrote ${OUTPUT}.`);
  }
}
