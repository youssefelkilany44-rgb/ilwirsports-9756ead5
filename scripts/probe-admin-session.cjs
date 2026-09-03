// Probe: after a real form login, does a cold full-page load of an admin
// route KEEP the session, with generous settle time? Prints per-step state.
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("https://ilwirsports.app/admin/login", { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForTimeout(3_000);
  await page.getByPlaceholder(/email/i).first().fill(m[1].trim());
  await page.getByPlaceholder(/password/i).first().fill(m[2].trim());
  await page.getByRole("button", { name: /sign in/i }).first().click();
  await page.waitForURL((u) => u.pathname.startsWith("/admin") && u.pathname !== "/admin/login", { timeout: 25_000 });
  console.log("login OK ->", page.url());

  for (const route of ["/admin/users", "/admin/analytics", "/admin/venues"]) {
    await page.goto(`https://ilwirsports.app${route}`, { waitUntil: "networkidle", timeout: 45_000 });
    await page.waitForTimeout(4_000); // generous: hydration + guard + role fetch
    const url = page.url();
    const len = ((await page.locator("body").textContent()) ?? "").trim().length;
    console.log(`${route}: final=${new URL(url).pathname} bodyChars=${len} ${new URL(url).pathname === route ? "KEPT" : "BOUNCED"}`);
  }
  await browser.close();
})();
