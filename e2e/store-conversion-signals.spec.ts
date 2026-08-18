import { expect, test } from "@playwright/test";

const EXPECTED = new Set(
  (process.env.STORE_SIGNAL_EXPECTATIONS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

const PRODUCT_PATH = process.env.STORE_SIGNAL_PRODUCT_PATH ?? "/product/ilwir-home-kit";

test.describe("truthful PDP conversion signals", () => {
  test.skip(
    EXPECTED.size === 0,
    "Set STORE_SIGNAL_EXPECTATIONS=popular,low-stock after preparing real paid-order/inventory data",
  );

  test("renders the explicitly seeded real-data signals", async ({ page }) => {
    await page.goto(PRODUCT_PATH, { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    if (EXPECTED.has("popular")) {
      await expect(page.getByTestId("pdp-popular-this-month")).toHaveText("Popular this month");
    }

    if (EXPECTED.has("low-stock")) {
      const signal = page.getByTestId("pdp-low-stock");
      await expect(signal).toBeVisible();
      const stock = Number(await signal.getAttribute("data-stock"));
      expect(Number.isInteger(stock)).toBe(true);
      expect(stock).toBeGreaterThan(0);
      expect(stock).toBeLessThan(10);
      await expect(signal).toHaveAttribute("data-variant-id", /.+/);
    }
  });
});
