// Probe: click TURN ON BARAKAH on /deen (signed-in member) and record what
// happens — free mode toggle or paywall? Then capture the prayer surface.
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
const p = await b.newPage({ viewport: { width: 375, height: 667 } });
await p.addInitScript(
  ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
  { ss: s },
);
await p.goto("https://ilwirsports.app/deen", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(3_000);
const btn = p.getByRole("button", { name: /turn on barakah/i });
console.log("barakah button present:", (await btn.count()) > 0);
if ((await btn.count()) > 0) {
  await btn.first().click();
  await p.waitForTimeout(3_000);
  console.log("after click URL:", p.url());
}
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
console.log("BODY AFTER:", t.slice(0, 1400));
// any payment/subscription surface?
console.log("paywall markers:", /checkout|payment|card details|subscribe|RM\s?\d|price/i.test(t));
await p.screenshot({ path: "C:/Users/joo/AppData/Local/Temp/opencode/deen-barakah.png" });
await b.close();
