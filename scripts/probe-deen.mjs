// Probe: full /deen body for a signed-in member (scrolled), to locate the
// prayer-times surface + zone label for CUJ-8.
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
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await p.waitForTimeout(1_500);
const t = ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ").trim();
console.log("FULL BODY:", t.slice(0, 1600));
await p.screenshot({ path: "C:/Users/joo/AppData/Local/Temp/opencode/deen-scrolled.png" });
await b.close();
