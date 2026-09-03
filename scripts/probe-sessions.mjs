// Probe: what join affordances exist on /sessions + first session detail.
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
await p.goto("https://ilwirsports.app/sessions", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(3_000);
const btns = await p.getByRole("button").allTextContents();
console.log("BUTTONS:", JSON.stringify(btns.slice(0, 20)));
const links = await p.locator('a[href*="/sessions/"]').all();
console.log("session detail links:", links.length);
if (links.length > 0) {
  const href = await links[0].getAttribute("href");
  console.log("first session href:", href);
  await links[0].click();
  await p.waitForTimeout(3_000);
  console.log("detail URL:", p.url());
  const dbtns = await p.getByRole("button").allTextContents();
  console.log("DETAIL BUTTONS:", JSON.stringify(dbtns.slice(0, 20)));
}
await b.close();
