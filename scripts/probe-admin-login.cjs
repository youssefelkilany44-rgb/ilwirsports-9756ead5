// One-off probe: does production /admin/login hydrate and sign in with a
// generous wait? Prints navigation outcome + auth responses only.
const { chromium } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const repo = path.resolve(__dirname, "..");
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const envFile = fs.readFileSync(path.join(repo, ".env"), "utf8");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const auth = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/auth/v1/")) auth.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto("https://ilwirsports.app/admin/login", { waitUntil: "networkidle", timeout: 60_000 });
  await page.waitForTimeout(3_000); // generous hydration
  await page.getByPlaceholder(/email/i).first().fill(m[1].trim());
  await page.getByPlaceholder(/password/i).first().fill(m[2].trim());
  await page.getByRole("button", { name: /sign in/i }).first().click();
  try {
    await page.waitForURL((u) => u.pathname.startsWith("/admin") && u.pathname !== "/admin/login", { timeout: 25_000 });
    console.log("NAVIGATED:", page.url());
  } catch {
    console.log("NO NAVIGATION. final url:", page.url());
  }
  console.log("auth responses:", auth.join(", ") || "none");
  await browser.close();
})();
