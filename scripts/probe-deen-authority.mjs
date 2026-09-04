// Probe: full Deen surface state (Barakah ON + KL location) — capture the
// AUTHORITY label and zone line to determine official vs estimated times.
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
const ctx = await b.newContext({
  viewport: { width: 375, height: 667 },
  geolocation: { latitude: 3.139, longitude: 101.687 },
  permissions: ["geolocation"],
});
const p = await ctx.newPage();
await p.addInitScript(
  ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
  { ss: s },
);
await p.goto("https://ilwirsports.app/deen", { waitUntil: "networkidle", timeout: 60_000 });
await p.waitForTimeout(3_000);
const barakah = p.getByRole("button", { name: /turn on barakah/i });
if ((await barakah.count()) > 0) { await barakah.first().click(); await p.waitForTimeout(3_000); }
const useloc = p.getByRole("button", { name: /use my location/i });
if ((await useloc.count()) > 0) { await useloc.first().click(); await p.waitForTimeout(4_000); }
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
const pick = (re) => { const mm = t.match(re); return mm ? mm[0].slice(0, 160) : null; };
console.log("AUTHORITY:", pick(/estimated[^.]{0,120}|official[^.]{0,120}|JAKIM[^.]{0,120}|calculation[^.]{0,120}|authority[^.]{0,120}/i));
console.log("ZONE:", pick(/zone[^.]{0,120}|WLY\d{2}|SGR\d{2}|Wilayah[^.]{0,80}|Selangor[^.]{0,40}|Kuala Lumpur[^.]{0,60}/i));
console.log("TIMES:", pick(/Fajr[^.]{0,60}|Subuh[^.]{0,60}|Asr[^.]{0,60}|Asar[^.]{0,60}|Maghrib[^.]{0,60}/i));
await b.close();
