import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = "https://ilwirsports.app";
const launchOptions = { headless: true };
if (existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe"))
  launchOptions.executablePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const browser = await chromium.launch(launchOptions);
const ctx = await browser.newContext({ storageState: join("D:/qa-auth", "admin.json") });
const page = await ctx.newPage();

const posts = [];
page.on("request", (req) => {
  if (req.method() === "POST" && req.url().includes("ilwirsports.app")) {
    const h = req.headers();
    posts.push({
      url: req.url().replace(baseUrl, ""),
      isServerFn: Object.keys(h).some((k) => k.toLowerCase().includes("serverfn")),
      serverFnId: h["x-tsr-serverfn"] ?? h["x-server-fn"] ?? h["x-tsr-serverfn-id"] ?? null,
      ct: h["content-type"] ?? null,
      body: (req.postData() ?? "").slice(0, 200),
    });
  }
});

const captured = [];
page.on("response", async (res) => {
  const req = res.request();
  if (req.method() === "POST" && res.url().includes("ilwirsports.app")) {
    let body = "";
    try {
      body = (await res.text()).slice(0, 500);
    } catch {}
    captured.push({ status: res.status(), url: res.url().replace(baseUrl, ""), ct: res.headers()["content-type"] ?? null, body });
  }
});

await page.goto(`${baseUrl}/admin/notifications/monitoring`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(14000);

console.log("=== POST requests ===");
for (const p of posts.slice(0, 8)) console.log(JSON.stringify(p));

console.log("\n=== POST responses ===");
for (const c of captured.slice(0, 8)) {
  console.log(`status=${c.status} ct=${c.ct} url=${c.url}`);
  console.log("  body:", c.body.replace(/\n/g, " ").slice(0, 400));
}

await browser.close();
