// Overnight probe 3: what does /store request? Log API responses + failures.
import { test } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4186";

test("store data layer", async ({ page }) => {
  test.setTimeout(180000);
  page.on("response", async (r) => {
    const url = r.url();
    if (url.includes("supabase") || url.includes("/api/") || url.includes("rest/v1")) {
      let hint = "";
      try { hint = (await r.text()).slice(0, 160).replace(/\n/g, " "); } catch { hint = "<unreadable>"; }
      console.log(`RESP ${r.status()} ${url.slice(0, 140)} :: ${hint}`);
    }
  });
  page.on("requestfailed", (r) => {
    console.log(`REQFAIL ${r.url().slice(0, 140)} :: ${r.failure()?.errorText}`);
  });
  await page.goto(`${BASE}/store`, { waitUntil: "commit", timeout: 90000 });
  await page.waitForTimeout(15000);
  const body = (await page.locator("body").innerText());
  const hasEmpty = /no products|nothing here|empty|coming soon|check back/i.test(body);
  console.log("EMPTY_STATE_HINT=" + hasEmpty);
  // dump section headings to see which grids rendered
  const heads = await page.locator("h1, h2, h3").allInnerTexts();
  console.log("HEADINGS=" + JSON.stringify(heads.slice(0, 30)));
});
