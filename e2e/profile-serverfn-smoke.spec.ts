import { expect, test, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

async function signIn(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel(/email/i).fill(ADMIN_EMAIL!);
  await page.getByLabel(/password/i).fill(ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((url) => !/\/login(?:\?|$)/.test(url.pathname + url.search), { timeout: 15_000 });
}

test.describe("profile server-fn smoke", () => {
  test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set");

  test("/profile loader path does not produce any GET /_serverFn 500", async ({ page }) => {
    const failures: Array<{ url: string; status: number; body: string }> = [];

    page.on("response", async (response) => {
      const url = response.url();
      if (!url.includes("/_serverFn/") || response.request().method() !== "GET") return;
      if (response.status() !== 500) return;
      failures.push({
        url,
        status: response.status(),
        body: (await response.text().catch(() => "")).slice(0, 2_000),
      });
    });

    await signIn(page);
    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});

    const bodyText = (await page.locator("body").innerText()).trim();
    expect(bodyText.length, "/profile rendered blank").toBeGreaterThan(40);
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
    expect(failures, `GET /_serverFn 500 failures: ${JSON.stringify(failures, null, 2)}`).toEqual([]);
  });
});
