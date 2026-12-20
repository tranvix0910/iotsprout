/**
 * The special-wheel and balancing starters (T15.15, T15.18): each opens from its /robotics
 * page, compiles, runs in the Sandbox tab, and the robot moves as its kinematics predict. The
 * run tests need COMPILER_URL (the compiler service), like the other Run tests.
 */
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 60_000 };
const telemetry = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

/** Opens a robot page, follows its starter link and presses Run in the 2D view. */
async function openAndRun(page: Page, slug: string, example: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/robotics/${slug}`);
  const link = page.getByTestId("open-starter");
  await expect(link).toHaveAttribute("href", `/playground?example=${example}`);
  await link.click();
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible(slow);
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByText("Top-down 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  await expect(page.getByTestId("telemetry")).toBeVisible(slow);
  return errors;
}

/** One telemetry sample: time and the given fields, read in one go so they share a frame. */
async function sample(page: Page, ids: string[]) {
  const [t, ...v] = await page.evaluate(
    (keys) =>
      keys.map((id) =>
        parseFloat(document.querySelector(`[data-telemetry="${id}"]`)?.textContent ?? "NaN"),
      ),
    ["time", ...ids],
  );
  return { t: t!, v: Object.fromEntries(ids.map((id, i) => [id, v[i]!])) };
}

/**
 * Samples the telemetry until the sandbox clock passes `to` seconds and returns the samples
 * taken between `from` and `to`, so checks only look inside one leg of the run.
 */
async function window(page: Page, from: number, to: number, ids: string[]) {
  const out: { t: number; v: Record<string, number> }[] = [];
  const start = Date.now();
  for (;;) {
    const s = await sample(page, ids);
    if (s.t >= from && s.t <= to) out.push(s);
    if (s.t > to || Date.now() - start > 180_000) break;
    await page.waitForTimeout(100);
  }
  expect(out.length, `samples between ${from} s and ${to} s`).toBeGreaterThan(1);
  return out;
}

test.describe("special wheels and balancing starters", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("mecanum car: drives forward, then strafes left without turning", async ({ page }) => {
    const errors = await openAndRun(page, "mecanum-vehicle", "robot-mecanum");
    // Forward leg (0-1.5 s): x grows, z stays.
    const fwd = await window(page, 0.3, 1.3, ["x", "z", "heading"]);
    expect(fwd.at(-1)!.v.x! - fwd[0]!.v.x!).toBeGreaterThan(0.15);
    for (const s of fwd) expect(Math.abs(s.v.z!)).toBeLessThan(0.03);
    // Strafe leg (1.5-3 s): z falls (left is −z), x stays, the heading does not change.
    const side = await window(page, 1.8, 2.9, ["x", "z", "heading"]);
    expect(side.at(-1)!.v.z! - side[0]!.v.z!).toBeLessThan(-0.15);
    expect(Math.abs(side.at(-1)!.v.x! - side[0]!.v.x!)).toBeLessThan(0.03);
    for (const s of [...fwd, ...side]) expect(Math.abs(s.v.heading!)).toBeLessThan(3);
    expect(errors).toEqual([]);
  });

  test("kiwi drive: drives forward, then spins on the spot", async ({ page }) => {
    const errors = await openAndRun(page, "kiwi-drive", "robot-kiwi");
    // A slow page can show the first spin frame as the window's last sample: stop at 1.8 s.
    const fwd = await window(page, 0.3, 1.8, ["x", "z", "heading"]);
    expect(fwd.at(-1)!.v.x! - fwd[0]!.v.x!).toBeGreaterThan(0.2);
    for (const s of fwd) expect(Math.abs(s.v.heading!)).toBeLessThan(5);
    // A slow CI page may catch only a few samples of the spin leg, close together, so check
    // the turn rate over the samples it got, with the heading unwrapped: it spins about 400°/s, so the total turn modulo 360° can read as almost nothing.
    const spin = await window(page, 2.3, 3.4, ["x", "z", "heading"]);
    // Only pairs under 0.3 s apart (under 180° at 400°/s) unwrap without aliasing.
    let turned = 0;
    let dt = 0;
    for (let i = 1; i < spin.length; i++) {
      const step = spin[i]!.t - spin[i - 1]!.t;
      if (step <= 0 || step > 0.3) continue;
      turned += ((spin[i]!.v.heading! - spin[i - 1]!.v.heading! + 540) % 360) - 180;
      dt += step;
    }
    console.log(`kiwi spin: ${turned.toFixed(1)} deg in ${dt.toFixed(2)} s`);
    expect(dt).toBeGreaterThan(0);
    expect(Math.abs(turned) / dt).toBeGreaterThan(100);
    const a = spin[0]!.v,
      b = spin.at(-1)!.v;
    expect(Math.hypot(b.x! - a.x!, b.z! - a.z!)).toBeLessThan(0.1);
    expect(errors).toEqual([]);
  });

  test("tank: turns on the spot, then climbs the ramp", async ({ page }) => {
    const errors = await openAndRun(page, "tracked-vehicle", "robot-tank");
    const turn = await window(page, 0.2, 2.8, ["x", "z", "heading"]);
    expect(Math.max(...turn.map((s) => Math.abs(s.v.heading!)))).toBeGreaterThan(120);
    for (const s of turn) expect(Math.hypot(s.v.x!, s.v.z!)).toBeLessThan(0.06);
    // Up the ramp: the chassis rises from 4 cm to the 20 cm platform.
    await expect.poll(() => telemetry(page, "y"), { timeout: 120_000 }).toBeGreaterThan(0.15);
    expect(errors).toEqual([]);
  });

  test("self-balancing robot: stays upright for 10 s", async ({ page }) => {
    const errors = await openAndRun(page, "self-balancing-robot", "robot-balance");
    // Unbalanced, the robot falls within 1.5 s; balanced, it rocks by a degree or two.
    const run = await window(page, 0.5, 10, ["pitch", "y"]);
    // Samples are a quarter second apart at best; a slow runner's last one can be at 8.9 s.
    expect(run.at(-1)!.t).toBeGreaterThan(8.5);
    expect(Math.max(...run.map((s) => Math.abs(s.v.pitch!)))).toBeLessThan(10);
    expect(await telemetry(page, "y")).toBeGreaterThan(0.04); // still standing on its wheels
    expect(errors).toEqual([]);
  });
});

test.describe("cart-pole starter", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("holds the rod upright for 8 s", async ({ page }) => {
    const errors = await openAndRun(page, "cart-pendulum", "robot-cartpole");
    const serial = page.getByTestId("serial");
    await window(page, 0, 8, ["x"]);
    // The sketch prints the rod angle from the pivot encoder 5 times a second.
    const angles = [...(await serial.innerText()).matchAll(/angle (-?[\d.]+)/g)].map((m) =>
      Math.abs(Number(m[1])),
    );
    expect(angles.length).toBeGreaterThan(20);
    expect(Math.max(...angles)).toBeLessThan(10);
    expect(errors).toEqual([]);
  });
});

test.describe("bicycle, ballbot and ball-on-plate starters", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("self-balancing bicycle: rides forward upright", async ({ page }) => {
    const errors = await openAndRun(page, "self-balancing-bicycle", "robot-bicycle");
    // Unsteered, it drops onto a skid at about 15° within a second.
    const run = await window(page, 1, 6, ["roll", "x"]);
    expect(Math.max(...run.map((s) => Math.abs(s.v.roll!)))).toBeLessThan(10);
    expect(run.at(-1)!.v.x! - run[0]!.v.x!).toBeGreaterThan(2);
    expect(errors).toEqual([]);
  });

  test("ballbot: stands on its ball", async ({ page }) => {
    const errors = await openAndRun(page, "ballbot", "robot-ballbot");
    const run = await window(page, 0.5, 8, ["pitch", "roll", "y"]);
    expect(run.at(-1)!.t).toBeGreaterThan(7);
    for (const s of run) {
      expect(Math.max(Math.abs(s.v.pitch!), Math.abs(s.v.roll!))).toBeLessThan(10);
      expect(s.v.y!).toBeGreaterThan(0.2); // the deck is still on top of the ball
    }
    expect(errors).toEqual([]);
  });

  test("ball on plate: brings the ball to the centre", async ({ page }) => {
    const errors = await openAndRun(page, "ball-on-plate", "robot-ball-plate");
    // The servo pulses (µs) show the plate's tilt: 1472 is level, about 10 µs per degree.
    // The ball starts 64 mm off the centre, so the plate first tilts hard to bring it back
    // (about 180 µs at 0.2 s), then levels out as the ball settles in the middle. The peak
    // lasts under half a second and telemetry refreshes 4 times a second, so a slow runner can
    // miss it: the early check only asks that the plate moved at all (a dead loop stays at 1472).
    const ids = ["in-servoX", "in-servoY"];
    const early = await window(page, 0.1, 2, ids);
    const tilt = (s: { v: Record<string, number> }) =>
      Math.max(Math.abs(s.v["in-servoX"]! - 1472), Math.abs(s.v["in-servoY"]! - 1472));
    expect(Math.max(...early.map(tilt))).toBeGreaterThan(8);
    const late = await window(page, 6, 8, ids);
    for (const s of late) expect(tilt(s)).toBeLessThan(40);
    // The sketch prints the ball's position (mm from the centre) 5 times a second, and only
    // while the ball presses on the panel: the last ones show it still on the plate, centred.
    const text = await page.getByTestId("serial").innerText();
    const pos = [...text.matchAll(/x (-?[\d.]+) y (-?[\d.]+)/g)].slice(-5);
    expect(pos.length).toBe(5);
    for (const m of pos) expect(Math.hypot(Number(m[1]), Number(m[2]))).toBeLessThan(10);
    expect(errors).toEqual([]);
  });
});

test("robot pages in scope open their starters and link their courses", async ({ page }) => {
  for (const [slug, example, course] of [
    ["mecanum-vehicle", "robot-mecanum", "special-wheels"],
    ["kiwi-drive", "robot-kiwi", "special-wheels"],
    ["tracked-vehicle", "robot-tank", "special-wheels"],
    ["self-balancing-robot", "robot-balance", "balance-control"],
    ["cart-pendulum", "robot-cartpole", "balance-control"],
    ["self-balancing-bicycle", "robot-bicycle", "balance-control"],
    ["ballbot", "robot-ballbot", "balance-control"],
    ["ball-on-plate", "robot-ball-plate", "balance-control"],
  ]) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toHaveAttribute(
      "href",
      `/playground?example=${example}`,
    );
    await expect(
      page.getByRole("main").getByRole("link", { name: /Special wheels|Balance/ }),
    ).toHaveAttribute("href", `/courses/${course}`);
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
  }
});
