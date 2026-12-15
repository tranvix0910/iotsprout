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

// Facts that libraries.txt and the Dockerfile do not carry. Each entry was checked against the
// files inside the built compiler image. A library or core missing here fails the script, so
// adding one to the image forces someone to look up its license.
export const ARDUINO_LIBRARIES = {
  Servo: {
    license: "LGPL-2.1-or-later",
    copyright: "Copyright (c) 2009 Michael Margolis",
    source: "https://github.com/arduino-libraries/Servo",
  },
  "LiquidCrystal I2C": {
    license: "No license published by the author",
    copyright: "Frank de Brabander (author in library.properties); based on work by DFRobot",
    source: "https://github.com/marcoschwartz/LiquidCrystal_I2C",
  },
  "DHT sensor library": {
    license: "MIT",
    copyright: "Copyright (c) 2020 Adafruit Industries",
    source: "https://github.com/adafruit/DHT-sensor-library",
  },
  "Adafruit Unified Sensor": {
    license: "Apache-2.0",
    copyright: "Copyright (C) 2008 The Android Open Source Project; Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_Sensor",
    dependencyOf: "DHT sensor library",
  },
  "Adafruit NeoPixel": {
    license: "LGPL-3.0-or-later",
    copyright: "Phil Burgess for Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_NeoPixel",
  },
  "Adafruit SSD1306": {
    license: "BSD-3-Clause",
    copyright: "Copyright (c) 2012, Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_SSD1306",
  },
  "Adafruit GFX Library": {
    license: "BSD-2-Clause",
    copyright: "Copyright (c) 2012 Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit-GFX-Library",
    dependencyOf: "Adafruit SSD1306",
  },
  "Adafruit BusIO": {
    license: "MIT",
    copyright: "Copyright (c) 2017 Adafruit Industries",
    source: "https://github.com/adafruit/Adafruit_BusIO",
    dependencyOf: "Adafruit SSD1306",
  },
};

export const ARDUINO_CORES = {
  "arduino:avr": {
    name: "Arduino AVR Boards core (includes Wire, SPI, SoftwareSerial, EEPROM, HID)",
    license: "LGPL-2.1-or-later (HID: ISC-style; SPI: GPL-2.0 or LGPL-2.1)",
    copyright:
      "Copyright (c) 2005-2013 Arduino Team, David A. Mellis, Nicholas Zambetti and others",
    source: "https://github.com/arduino/ArduinoCore-avr",
    toolchain: [
      {
        name: "avr-libc (C library linked into firmware)",
        license: "BSD-3-Clause",
        copyright: "Copyright (c) 2002-2007 Marek Michalkiewicz, Joerg Wunsch and others",
        source: "https://github.com/avrdudes/avr-libc",
      },
      {
        name: "avr-gcc and libgcc (compiler and its runtime library)",
        license: "GPL-3.0-or-later WITH GCC-exception-3.1",
        copyright: "Copyright (C) 2017 Free Software Foundation, Inc.",
        source: "https://gcc.gnu.org",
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
  return name.replace(
    /-(darwin|linux|linuxmusl|win32|freebsd|android|wasm32|openharmony)(-[a-z0-9]+)*$/,
    "-<platform>",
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
  const copyright = [...licenseTexts, ...read(NOTICE_FILE)].flatMap(copyrightLines);
  const author = authorName(pkg.author);
  return {
    name: stableName(pkg.name, pkg),
    version: pkg.version,
    license,
    copyright: copyright.length ? [...new Set(copyright)] : author ? [author] : [],
    source: sourceUrl(pkg, `https://www.npmjs.com/package/${pkg.name}`),
    texts: licenseTexts.map(licenseBody),
  };
}

/** @param {Record<string, {paths: string[]}[]>} byLicense output of `pnpm licenses list --json` */
export function collectNpm(byLicense, read = readPackage) {
  const entries = new Map();
  for (const [license, pkgs] of Object.entries(byLicense)) {
    for (const p of pkgs) {
      for (const dir of p.paths) {
        const e = read(dir, license);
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

export function collectArduino(librariesTxt, dockerfile) {
  const pinned = parseLibraries(librariesTxt);
  const { cli, cores } = parseDockerfile(dockerfile);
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
  const names = new Set(pinned.map((l) => l.name));
  const libraries = [
    ...pinned.map((l) => ({ ...ARDUINO_LIBRARIES[l.name], name: l.name, version: l.version })),
    // Dependencies arduino-cli installs on its own; listed only when their parent is.
    ...Object.entries(ARDUINO_LIBRARIES)
      .filter(([n, m]) => m.dependencyOf && names.has(m.dependencyOf) && !names.has(n))
      .map(([n, m]) => ({ ...m, name: n, version: "" })),
  ];
  return {
    cli: { ...ARDUINO_CLI, name: "arduino-cli", version: cli },
    cores: cores.map((c) => ({ ...ARDUINO_CORES[c.id], id: c.id, version: c.version })),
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
  // One copy of each distinct license text, numbered in order of first use.
  const texts = [];
  const indexOf = new Map();
  const refs = npm.map((e) =>
    e.texts
      .filter((t) => t.trim())
      .map((t) => {
        const k = bodyKey(t);
        if (!indexOf.has(k)) {
          texts.push({ text: t, license: e.license });
          indexOf.set(k, texts.length);
        }
        return indexOf.get(k);
      }),
  );
  const unique = (a) => [...new Set(a)];
  const version = (v) => v || "latest at image build (not pinned)";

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
        unique(refs[i])
          .map((n) => `[${n}](#license-text-${n})`)
          .join(", ") || "No license file in the package; see source",
      ]),
    ),
    "",
    "## Part 2: Software in the firmware we compile for you",
    "",
    "When you run a sketch, our compiler turns your sketch into **firmware**: the program file the simulated Arduino runs. The firmware contains your code plus parts of the libraries below. Some of them use the **LGPL** license, which lets you use them in any program, including closed ones, as long as you can see and change the library's source code. Every library's full source code is available at the link in its row.",
    "",
    row(["Name", "Version", "License", "Copyright", "Source"]),
    row(["---", "---", "---", "---", "---"]),
    ...arduino.cores.flatMap((c) => [
      row([c.name, version(c.version), c.license, c.copyright, c.source]),
      ...c.toolchain.map((t) =>
        row([t.name, "installed with the core", t.license, t.copyright, t.source]),
      ),
    ]),
    ...arduino.libraries.map((l) =>
      row([
        l.dependencyOf ? `${l.name} (needed by ${l.dependencyOf})` : l.name,
        version(l.version),
        l.license,
        l.copyright,
        l.source,
      ]),
    ),
    "",
    `The compiler itself is ${arduino.cli.name} ${arduino.cli.version} (${arduino.cli.license}, ${arduino.cli.copyright}, ${arduino.cli.source}). It runs on our server and is not part of your firmware.`,
    "",
    "## License texts",
    "",
    "Copyright lines are listed in the tables above and removed from these texts, so packages that share a license share one copy.",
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
