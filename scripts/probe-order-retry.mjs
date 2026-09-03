// Retry payment on order 22a49f6d via View-my-orders, watching for 3DS.
import { chromium, request } from "@playwright/test";
import fs from "node:fs";
const ORDER = "22a49f6d-8048-4c2e-b350-a1b92b30c372";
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
await p.goto("https://ilwirsports.app/orders", { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
await p.waitForTimeout(3_000);
console.log("ORDERS URL:", p.url());
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
console.log("ORDERS BODY:", t.slice(0, 400));
const orderLink = p.getByRole("link", { name: /22a49f6d|81\.10|obsidian/i }).first();
console.log("order link present:", (await orderLink.count()) > 0);
if ((await orderLink.count()) > 0) {
  await orderLink.click();
  await p.waitForTimeout(4_000);
  console.log("ORDER DETAIL URL:", p.url());
  const payBtns = await p.getByRole("button").allTextContents();
  console.log("DETAIL BUTTONS:", JSON.stringify(payBtns.slice(0, 10)));
}
await b.close();
