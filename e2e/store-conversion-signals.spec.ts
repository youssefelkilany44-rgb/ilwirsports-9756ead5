import { expect, test } from "@playwright/test";

const SUPPORTED_EXPECTATIONS = new Set(["popular", "low-stock"]);
const configuredExpectations = (process.env.STORE_SIGNAL_EXPECTATIONS ?? "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);
const unknownExpectations = configuredExpectations.filter(
  (value) => !SUPPORTED_EXPECTATIONS.has(value),
);

if (unknownExpectations.length > 0) {
  throw new Error(
    `Unsupported STORE_SIGNAL_EXPECTATIONS value(s): ${unknownExpectations.join(", ")}. ` +
      `Supported values: ${[...SUPPORTED_EXPECTATIONS].join(", ")}`,
  );
}

const EXPECTED = new Set(configuredExpectations);
const expectedVariantId = process.env.STORE_EXPECTED_VARIANT_ID?.trim();
const expectedStockRaw = process.env.STORE_EXPECTED_STOCK?.trim();
const expectedStock = expectedStockRaw === undefined ? Number.NaN : Number(expectedStockRaw);

if (
  EXPECTED.has("low-stock") &&
  (!expectedVariantId || !Number.isInteger(expectedStock) || expectedStock < 1 || expectedStock > 9)
) {
  throw new Error(
    "low-stock proof requires STORE_EXPECTED_VARIANT_ID and integer STORE_EXPECTED_STOCK from 1 to 9",
  );
}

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
      await expect(signal).toHaveAttribute("data-variant-id", expectedVariantId!);
      await expect(signal).toHaveAttribute("data-stock", String(expectedStock));
    }
  });
});
