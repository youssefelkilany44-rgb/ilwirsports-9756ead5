// Probe: does Pay open a popup/redirect (3DS) that automation missed?
import { chromium, request } from "@playwright/test";
import fs from "node:fs";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
const api = await request.newContext({ baseURL: S, extraHTTPHeaders: { apikey: K } });
const r = await api.post("/auth/v1/token?grant_type=password", {
  data: { email: m[1].trim(), password: m[2].trim() },
});
const s = await r.json();
await api.dispose();
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 375, height: 667 } });
await ctx.addInitScript(
  ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
  { ss: s },
);
const p = await ctx.newPage();
const popupP = new Promise((resolve) => {
  const t = setTimeout(() => resolve(null), 25_000);
  ctx.once("page", async (pg) => { clearTimeout(t); resolve(pg); });
});
await p.goto("https://ilwirsports.app/product/ilwir-obsidian-energy", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(3_000);
const sizeBtn = p.getByRole("button", { name: /^M$/ }).first();
if ((await sizeBtn.count()) > 0) { await sizeBtn.click(); await p.waitForTimeout(1_000); }
await p.getByRole("button", { name: /buy now/i }).first().click();
await p.waitForTimeout(4_000);
await p.goto("https://ilwirsports.app/checkout", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(2_000);
for (const [re, val] of [[/full name/i, "QA Member"], [/^phone/i, "+60123456789"], [/address/i, "1 Test Street"], [/^city/i, "Kuala Lumpur"], [/postcode|postal/i, "50000"]]) {
  const f = p.getByLabel(re).first();
  if ((await f.count()) > 0) await f.fill(val);
}
await p.getByRole("button", { name: /continue|next|proceed to pay|pay/i }).first().click();
await p.waitForTimeout(5_000);
await p.getByRole("button", { name: /pay securely/i }).first().click();
await p.waitForTimeout(8_000);
const hpFrame = p.frames().find((f) => /sandbox\.hit-pay\.com/.test(f.url()));
const cardTab = hpFrame.getByText(/^\s*CARD\s*$/i).first();
if ((await cardTab.count()) > 0) await cardTab.click();
await p.waitForTimeout(3_000);
const nameField = hpFrame.getByPlaceholder(/full name|name/i).first();
if ((await nameField.count()) > 0) await nameField.fill("QA Member");
const cardFrame = p.frames().find((f) => /elements-inner-card-/.test(f.url()));
if (cardFrame) {
  await cardFrame.getByPlaceholder("Card number").fill("4111111111111111");
  await cardFrame.getByPlaceholder("MM / YY").fill("12/30");
  await cardFrame.getByPlaceholder("CVC").fill("123");
}
await hpFrame.getByRole("button", { name: /pay rm/i }).first().click();
const popup = await popupP;
console.log("POPUP OPENED:", popup ? await popup.url().then((u) => u.slice(0, 120)) : "none");
await p.waitForTimeout(10_000);
console.log("MAIN URL:", p.url());
if (popup) {
  await popup.waitForTimeout(5_000);
  console.log("POPUP URL:", popup.url().slice(0, 160));
  const pt = ((await popup.locator("body").textContent().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
  console.log("POPUP BODY:", pt.slice(0, 300));
}
await b.close();
