// Probe 2: scroll + tabs on /sessions to find a real joinable session card.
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
for (let i = 0; i < 4; i++) {
  await p.evaluate(() => window.scrollBy(0, 600));
  await p.waitForTimeout(800);
}
const tabs = await p.getByRole("tab").allTextContents().catch(() => []);
console.log("TABS:", JSON.stringify(tabs.slice(0, 10)));
const allLinks = await p.locator('a[href^="/sessions/"]').all();
const hrefs = [];
for (const l of allLinks.slice(0, 12)) hrefs.push(await l.getAttribute("href"));
console.log("SESSION LINKS:", JSON.stringify(hrefs));
const body = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
console.log("RSVP-ish words:", /rsvp|going|join session|book spot|reserve/i.test(body));
console.log("BODY TAIL:", body.slice(-400));
await b.close();
