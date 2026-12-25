/**
 * MQTT in the browser: the playground's Network tab, the device dashboard, and a sketch and
 * the dashboard talking through the broker.
 * - Always: the dashboard opens with the smart-garden widgets and can be edited.
 * - With COMPILER_URL: the remote-control lesson runs; signed out, its messages stay in the page.
 * - With COMPILER_URL, DATABASE_URL, AUTH_SECRET, AUTH_EMAIL_OUTBOX, MQTT_AUTH_SECRET and
 *   MQTT_WS_URL (a running broker, see services/mqtt/README.md): the sketch and a dashboard
 *   in another tab switch the LED through the real broker, and the layout is saved per user.
 *   The broker needs MQTT_CHECK_URL (this server's /api/mqtt/check) for the revocation step.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import mqtt from "mqtt";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);
const broker = accounts && !!(process.env.MQTT_AUTH_SECRET && process.env.MQTT_WS_URL);
const compiler = !!process.env.COMPILER_URL;
const REMOTE = "/courses/iot-with-mqtt/03-remote-control";

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

const widget = (page: Page, id: string) => page.locator(`[data-widget="${id}"]`);

async function runRemoteControl(page: Page) {
  await page.goto(REMOTE);
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Show a hint" }).click();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Load the solution" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
  await page.getByRole("tab", { name: "Network", exact: true }).click();
}

async function publish(page: Page, topic: string, message: string) {
  await page.getByLabel("Topic", { exact: true }).fill(topic);
  await page.getByLabel("Message", { exact: true }).fill(message);
  await page.getByRole("button", { name: "Publish" }).click();
}

test.describe("dashboard", () => {
  test.setTimeout(60_000);

  test("opens with the smart-garden widgets, and widgets can be added and removed", async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto("/dashboard");
    await expect(page.getByTestId("link-state")).not.toHaveAttribute("data-mode", "connecting");
    for (const id of ["moisture", "moisture-chart", "pump", "auto", "alert"])
      await expect(widget(page, id)).toBeVisible();

    await page.getByRole("button", { name: "Edit widgets" }).click();
    const form = page.getByRole("form", { name: "Add a widget" });
    await form.getByLabel("Kind").selectOption("text");
    await form.getByLabel("Title").fill("Greeting");
    await form.getByLabel("Topic").fill("hello/+");
    await form.getByRole("button", { name: "Add widget" }).click();
    await expect(form.getByRole("alert")).toContainText("without + or #");
    await form.getByLabel("Topic").fill("hello");
    await form.getByRole("button", { name: "Add widget" }).click();
    await expect(widget(page, "greeting")).toBeVisible();
    await page.getByRole("button", { name: "Remove Alerts" }).click();
    await expect(widget(page, "alert")).toHaveCount(0);

    // Signed out, the layout lives in this browser and survives a reload.
    await expect(page.getByText("Saved in this browser.")).toBeVisible();
    await page.waitForTimeout(800);
    await page.reload();
    await expect(widget(page, "greeting")).toBeVisible();
    await expect(widget(page, "alert")).toHaveCount(0);
    await expect(page.getByTestId("link-state")).toHaveAttribute("data-mode", "local");
    expect(errors).toEqual([]);
  });
});

test.describe("a sketch on the virtual network", () => {
  test.skip(!compiler, "needs COMPILER_URL (the compiler service)");
  test.skip(broker, "signed-out run; the broker test covers the rest");
  test.setTimeout(90_000);

  test("signed out, the Network tab switches the remote-control LED in the page", async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await runRemoteControl(page);
    await expect(page.getByTestId("network-state")).toHaveAttribute("data-mode", "local");
    const led = page.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", false);
    await publish(page, "led", "on");
    await expect(led).toHaveJSProperty("value", true, { timeout: 5000 });
    await expect(page.getByTestId("network-log")).toContainText("led/state on");
    await publish(page, "led", "off");
    await expect(led).toHaveJSProperty("value", false, { timeout: 5000 });
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    expect(errors).toEqual([]);
  });
});

async function signIn(page: Page, callback: string) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  await page.goto(`/signin?callbackUrl=${encodeURIComponent(callback)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  let url: string | undefined;
  await expect
    .poll(async () => {
      const lines = (await readFile(outbox!, "utf8").catch(() => "")).trim().split("\n");
      url = lines
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { to: string; url: string })
        .findLast((m) => m.to === email)?.url;
      return !!url;
    })
    .toBe(true);
  const link = new URL(url!);
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId("account-email").filter({ visible: true })).toHaveText(email);
}

/** Connects the way a board does, with the password from the dashboard. */
async function boardConnects(password: string): Promise<boolean> {
  const opts = { username: "token", password, reconnectPeriod: 0 };
  const client = mqtt.connect(process.env.MQTT_WS_URL!, opts);
  const ok = await new Promise<boolean>((resolve) => {
    client.once("connect", () => resolve(true));
    client.once("error", () => resolve(false));
  });
  client.end(true);
  return ok;
}

test.describe("through the real broker", () => {
  test.skip(!broker || !compiler, "needs a broker, accounts and the compiler (see the top)");
  test.setTimeout(120_000);

  test("the dashboard switches the simulated LED and sees the state it reports", async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const sim = await ctx.newPage();
    const errors = watchErrors(sim);
    await signIn(sim, REMOTE);
    await runRemoteControl(sim);
    await expect(sim.getByTestId("network-state")).toHaveAttribute("data-mode", "broker");
    await expect(sim.getByTestId("network-state")).toContainText("Connected to the broker");

    // The dashboard in a second tab: its own WebSocket connection to the broker.
    const dash = await ctx.newPage();
    const dashErrors = watchErrors(dash);
    await dash.goto("/dashboard");
    await expect(dash.getByTestId("link-state")).toContainText("Connected to the broker");
    await dash.getByRole("button", { name: "Edit widgets" }).click();
    const form = dash.getByRole("form", { name: "Add a widget" });
    await form.getByLabel("Kind").selectOption("switch");
    await form.getByLabel("Title").fill("Desk LED");
    await form.getByLabel("Topic").fill("led");
    await form.getByRole("button", { name: "Add widget" }).click();
    await form.getByLabel("Kind").selectOption("text");
    await form.getByLabel("Title").fill("LED state");
    await form.getByLabel("Topic").fill("led/state");
    await form.getByRole("button", { name: "Add widget" }).click();

    const led = sim.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", false);
    await dash.getByRole("switch", { name: "Desk LED" }).click();
    await expect(led).toHaveJSProperty("value", true, { timeout: 10_000 });
    await expect(widget(dash, "led-state").getByTestId("value")).toContainText("on");
    await dash.getByRole("switch", { name: "Desk LED" }).click();
    await expect(led).toHaveJSProperty("value", false, { timeout: 10_000 });
    await expect(widget(dash, "led-state").getByTestId("value")).toContainText("off");

    // The layout is saved to the account: a fresh browser with the session sees it.
    await dash.waitForTimeout(1000);
    const other = await browser.newContext();
    await other.addCookies(await ctx.cookies());
    const page2 = await other.newPage();
    const errors2 = watchErrors(page2);
    await page2.goto("/dashboard");
    await expect(page2.getByText("Saved to your account.")).toBeVisible();
    await expect(widget(page2, "desk-led")).toBeVisible();
    // Retained: the state the sketch reported is there before anything new is sent.
    await expect(widget(page2, "led-state").getByTestId("value")).toContainText("off");

    // Credentials for a real board: a 30-day token for this user's space.
    await page2.getByRole("button", { name: "Show board credentials" }).click();
    await expect(page2.getByTestId("device-username")).toHaveText("token");
    await expect(page2.getByTestId("device-prefix")).toHaveText(/^u\/[A-Za-z0-9_-]+\/$/);

    // Revoking them locks the board out but leaves the learner's open pages connected.
    const password = await page2.getByTestId("device-password").innerText();
    expect(await boardConnects(password)).toBe(true);
    page2.once("dialog", (d) => void d.accept());
    await page2.getByRole("button", { name: "Revoke all board credentials" }).click();
    await expect(page2.getByText("Connected boards are cut off within a minute.")).toBeVisible();
    expect(await boardConnects(password)).toBe(false);
    await expect(dash.getByTestId("link-state")).toContainText("Connected to the broker");

    await sim.getByRole("button", { name: "Stop", exact: true }).click();
    expect([...errors, ...dashErrors, ...errors2]).toEqual([]);
    await Promise.all([ctx.close(), other.close()]);
  });
});
