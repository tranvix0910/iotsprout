import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  ARDUINO_LIBRARIES,
  collectArduino,
  collectNpm,
  copyrightLines,
  generate,
  licenseBody,
  OUTPUT,
  parseDockerfile,
  parseLibraries,
  readPackage,
  runsOnLinux,
  render,
  sourceUrl,
  stableName,
} from "./generate-notices.mjs";

const MIT = (holder) => `MIT License

Copyright (c) 2020 ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy.
The above copyright notice and this permission notice shall be included in all copies.
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM.`;

function fakePackage(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "notices-"));
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

test("copyrightLines finds holders and skips license boilerplate", () => {
  assert.deepEqual(copyrightLines(MIT("Jane Doe")), ["Copyright (c) 2020 Jane Doe"]);
  assert.deepEqual(
    copyrightLines(" * Copyright 2019 A\n(c) B\nMIT License & © C\nRedistributions of source code"),
    ["Copyright 2019 A", "(c) B", "MIT License & © C"],
  );
  assert.deepEqual(copyrightLines("   Copyright [yyyy] [name of copyright owner]"), []);
  assert.deepEqual(
    copyrightLines("(c) You must retain, in the Source form\n## Copyright\ncopyright in it."),
    [],
  );
});

test("licenseBody drops copyright lines so identical licenses share one text", () => {
  assert.equal(licenseBody(MIT("A")), licenseBody(MIT("B")));
  assert.match(licenseBody(MIT("A")), /^MIT License\n\nPermission/);
});

test("stableName hides the OS and CPU only for platform builds", () => {
  const platform = { os: ["darwin"], cpu: ["arm64"] };
  assert.equal(
    stableName("@img/sharp-libvips-darwin-arm64", platform),
    "@img/sharp-libvips-<platform>",
  );
  assert.equal(stableName("@next/swc-linux-x64-gnu", platform), "@next/swc-<platform>");
  assert.equal(stableName("@img/sharp-linuxmusl-arm64", platform), "@img/sharp-<platform>");
  assert.equal(stableName("@esbuild/darwin-arm64", platform), "@esbuild/<platform>");
  assert.equal(stableName("detect-libc", {}), "detect-libc");
});

test("sourceUrl normalizes repository forms", () => {
  assert.equal(
    sourceUrl({ repository: "git+https://github.com/a/b.git" }),
    "https://github.com/a/b",
  );
  assert.equal(
    sourceUrl({ repository: { url: "git@github.com:a/b.git" } }),
    "https://github.com/a/b",
  );
  assert.equal(sourceUrl({ repository: "a/b" }), "https://github.com/a/b");
  assert.equal(sourceUrl({ homepage: "https://x.dev" }), "https://x.dev");
  assert.equal(sourceUrl({}, "https://npm/x"), "https://npm/x");
});

test("readPackage reads license, notice and falls back to the author", () => {
  const withFile = fakePackage({
    "package.json": { name: "a", version: "1.0.0", repository: "a/a" },
    LICENSE: MIT("Alice"),
    NOTICE: "Copyright 2021 Alice Corp",
  });
  const e = readPackage(withFile, "MIT");
  assert.deepEqual(e.copyright, ["Copyright (c) 2020 Alice", "Copyright 2021 Alice Corp"]);
  // Apache-2.0 4(d): the NOTICE file travels whole, next to the license text.
  assert.equal(e.texts.length, 2);
  assert.equal(e.texts[1], "Copyright 2021 Alice Corp");

  const bare = fakePackage({
    "package.json": { name: "b", version: "2.0.0", author: "Bob <bob@x.dev>" },
  });
  assert.deepEqual(readPackage(bare, "ISC").copyright, ["Bob"]);
  assert.deepEqual(readPackage(bare, "ISC").texts, []);
});

test("collectNpm merges paths of one version and sorts by name", () => {
  const a = fakePackage({ "package.json": { name: "zeta", version: "1.0.0" }, LICENSE: MIT("Z") });
  const b = fakePackage({ "package.json": { name: "alpha", version: "1.0.0" }, LICENSE: MIT("A") });
  const list = collectNpm({ MIT: [{ paths: [a, a] }, { paths: [b] }] });
  assert.deepEqual(
    list.map((e) => e.name),
    ["alpha", "zeta"],
  );
});

test("collectNpm leaves out builds that never run on Linux", () => {
  const mac = fakePackage({
    "package.json": { name: "fsevents", version: "2.3.3", os: ["darwin"] },
    LICENSE: MIT("F"),
  });
  const any = fakePackage({ "package.json": { name: "chokidar", version: "4.0.0" } });
  assert.deepEqual(
    collectNpm({ MIT: [{ paths: [mac] }, { paths: [any] }] }).map((e) => e.name),
    ["chokidar"],
  );
  assert.equal(runsOnLinux(["linux", "darwin"]), true);
  assert.equal(runsOnLinux(["!win32"]), true);
  assert.equal(runsOnLinux(["!linux"]), false);
  assert.equal(runsOnLinux(["darwin"]), false);
});

const DOCKERFILE = `FROM python
ARG ARDUINO_CLI_VERSION=1.6.0
RUN arduino-cli core update-index && arduino-cli core install arduino:avr
`;

test("parses libraries.txt and the Dockerfile", () => {
  assert.deepEqual(parseLibraries("# c\n\nServo@1.3.0\nLiquidCrystal I2C@1.1.2\n"), [
    { name: "Servo", version: "1.3.0" },
    { name: "LiquidCrystal I2C", version: "1.1.2" },
  ]);
  assert.deepEqual(parseDockerfile(DOCKERFILE), {
    cli: "1.6.0",
    cores: [{ id: "arduino:avr", version: "" }],
  });
  assert.deepEqual(
    parseDockerfile(DOCKERFILE.replace("arduino:avr", "arduino:avr@1.8.6 rp2040:rp2040")).cores,
    [
      { id: "arduino:avr", version: "1.8.6" },
      { id: "rp2040:rp2040", version: "" },
    ],
  );
  assert.throws(() => parseDockerfile("FROM x"), /ARDUINO_CLI_VERSION/);
});

test("collectArduino adds automatic dependencies and refuses unknown libraries", () => {
  const { libraries } = collectArduino("Adafruit SSD1306@2.5.18\n", DOCKERFILE);
  assert.deepEqual(
    libraries.map((l) => l.name),
    ["Adafruit SSD1306", "Adafruit GFX Library", "Adafruit BusIO"],
  );
  assert.throws(() => collectArduino("Mystery Lib@1.0.0\n", DOCKERFILE), /Mystery Lib/);
  assert.throws(
    () => collectArduino("", DOCKERFILE.replace("arduino:avr", "mystery:core")),
    /mystery:core/,
  );
});

test("render escapes table cells and links each package to a shared license text", () => {
  const npm = [
    { name: "a", version: "1", license: "MIT", copyright: ["A | B"], source: "s", texts: ["T"] },
    { name: "b", version: "1", license: "MIT", copyright: [], source: "s", texts: ["T"] },
    { name: "c", version: "1", license: "ISC", copyright: [], source: "s", texts: [] },
  ];
  const md = render(npm, collectArduino("Servo@1.3.0\n", DOCKERFILE));
  assert.match(md, /\| a \| 1 \| MIT \| A \\\| B \| s \| \[1\]\(#license-text-1\) \|/);
  assert.equal(
    render(
      [{ ...npm[2], name: "x-<platform>", copyright: ["J <j@x.dev> {y}"] }],
      collectArduino("", DOCKERFILE),
    ).includes("| x-\\<platform\\> | 1 | ISC | J \\<j@x.dev\\> \\{y\\} |"),
    true,
  );
  assert.match(md, /\| b \| 1 \| MIT \| Not stated in the package \| s \| \[1\]/);
  assert.match(md, /\| c .* No license file in the package; see source \|/);
  // One shared npm text, then the core LGPL-2.1 (reused by Servo) and avr-libc.
  assert.equal(md.match(/^### License text/gm).length, 3);
  assert.match(md, /\| Servo \| 1\.3\.0 \| LGPL-2\.1-or-later \|/);
  assert.match(md, /latest at image build \(not pinned\)/);
});

test("firmware rows link to the license texts shipped with each library", () => {
  const md = render([], collectArduino("Servo@1.3.0\nAdafruit NeoPixel@1.16.0\n", DOCKERFILE));
  assert.match(
    md,
    /\| Servo \| 1\.3\.0 \| LGPL-2\.1-or-later \| .* \| \[1\]\(#license-text-1\) \|/,
  );
  // The core and Servo share the LGPL-2.1 text; NeoPixel needs LGPL-3.0 plus the GPL-3.0 it amends.
  assert.match(md, /\| Adafruit NeoPixel .* \[3\]\(#license-text-3\), \[4\]\(#license-text-4\) \|/);
  assert.match(md, /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 2\.1/);
  assert.match(md, /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.match(
    render([], collectArduino("LiquidCrystal I2C@1.1.2\n", DOCKERFILE)),
    /\| LiquidCrystal I2C .* \| None \|/,
  );
});

test("every firmware license file named in the script exists", () => {
  const lib = Object.keys(ARDUINO_LIBRARIES).join("\n");
  assert.doesNotThrow(() => collectArduino(lib, DOCKERFILE));
});

test("render picks a code fence longer than any backtick run in the text", () => {
  const npm = [
    { name: "a", version: "1", license: "MIT", copyright: [], source: "s", texts: ["x ```` y"] },
  ];
  assert.match(render(npm, collectArduino("", DOCKERFILE)), /^`{5}text$/m);
});

test("committed notices match the installed dependencies", () => {
  const root = path.resolve(import.meta.dirname, "..");
  assert.equal(readFileSync(path.join(root, OUTPUT), "utf8"), generate(root));
});

test("parseDockerfile resolves ARG defaults in core versions", () => {
  const text = `ARG ARDUINO_CLI_VERSION=1.6.0
ARG ESP32_CORE_VERSION=3.3.13
RUN arduino-cli core install esp32:esp32@\${ESP32_CORE_VERSION}`;
  assert.deepEqual(parseDockerfile(text).cores, [{ id: "esp32:esp32", version: "3.3.13" }]);
});
