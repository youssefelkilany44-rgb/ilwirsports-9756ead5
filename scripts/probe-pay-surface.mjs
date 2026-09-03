// Probe: the /checkout PAY step surface (member, cart pre-filled via UI).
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
console.log("PAY URL:", p.url());
const btns = await p.getByRole("button").allTextContents();
console.log("PAY BUTTONS:", JSON.stringify(btns.slice(0, 15)));
const frames = p.frames().map((f) => f.url()).filter((u) => u && u !== p.url());
console.log("IFRAMES:", JSON.stringify(frames.slice(0, 6)));
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
console.log("PAY BODY:", t.slice(0, 700));
await p.screenshot({ path: "C:/Users/joo/AppData/Local/Temp/opencode/pay-surface.png" });
await b.close();
