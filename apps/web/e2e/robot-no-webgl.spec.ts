/**
 * The Robot tab with WebGL turned off in the browser (UX review round 1): the builder must show
 * its part lists and a message, never take the playground down with a renderer error.
 */
import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-webgl", "--disable-3d-apis"] } });

test.describe("robot builder without WebGL", () => {
  test.setTimeout(120_000);

  test("the Robot tab keeps the page and offers the part lists", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/playground?example=robot-square&view=sandbox");
    await expect(page.getByRole("tab", { name: "Robot" })).toBeVisible({ timeout: 60_000 });
    await page.getByRole("tab", { name: "Robot" }).click();
    await expect(page.getByTestId("builder-no-webgl")).toBeVisible();
    await expect(page.getByTestId("builder-scene")).toHaveCount(0);
    // The rest of the playground is still there.
    await expect(page.getByRole("tablist", { name: "Workspace" })).toBeVisible();
    // A part can still be added with the attach list.
    const parts = page.getByTestId("robot-stats").locator('[data-stat="parts"]');
    const n = Number(await parts.textContent());
    await page.getByLabel("Find a part").fill("caster");
    await page.locator("[data-mech]").first().click();
    await page.getByTestId("attach").locator('[data-snap="free"]').click();
    await expect(parts).toHaveText(String(n + 1));
    expect(errors).toEqual([]);
  });
});
