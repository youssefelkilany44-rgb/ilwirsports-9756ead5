// Recon: member cart -> checkout payment surface (NO payment submitted).
// Reports: purchasable variant, checkout fields, payment method surface.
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
// cheapest in-stock variant via PostgREST (public read)
const pv = await fetch(`${S}/rest/v1/product_variants?select=id,product_id,price_cents,stock,size,products(title)&stock=gt.0&order=price_cents.asc&limit=12`, {
  headers: { apikey: K, Authorization: `Bearer ${s.access_token}` },
});
console.log("products query:", pv.status);
console.log(JSON.stringify(await pv.json(), null, 1).slice(0, 900));
await api.dispose();
await b_close();
async function b_close() {}
