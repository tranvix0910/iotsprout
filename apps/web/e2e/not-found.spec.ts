/**
 * Links to things that do not exist answer HTTP 404, not a 200 page that only says "not
 * found", so link checkers and scripts see the truth.
 */
import { expect, test } from "@playwright/test";

const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET);

test("a certificate ID that was never issued answers 404 with the not-found page", async ({
  page,
}) => {
  test.skip(!accounts, "certificates need DATABASE_URL and AUTH_SECRET");
  const ids = [crypto.randomUUID(), "not-a-uuid", "11111111-2222-3333-4444-555555555555"];
  for (const id of ids) {
    const res = await page.goto(`/certificates/${id}`);
    expect(res?.status(), id).toBe(404);
    await expect(page.getByText("Page not found")).toBeVisible();
    await expect(page.getByTestId("certificate")).toHaveCount(0);
  }
});
