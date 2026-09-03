// Poll order status via the MEMBER's own scoped read (RLS user_id).
import fs from "node:fs";
const ORDER = "22a49f6d-8048-4c2e-b350-a1b92b30c372";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: K, "Content-Type": "application/json" },
  body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
});
const { access_token, user } = await r.json();
const H = { apikey: K, Authorization: `Bearer ${access_token}` };
// discover order columns
const cols = await fetch(`${S}/rest/v1/orders?select=*&limit=1`, { headers: H });
console.log("member orders select status:", cols.status);
const deadline = Date.now() + 240_000;
let last = "";
while (Date.now() < deadline) {
  const q = await fetch(`${S}/rest/v1/orders?select=*&id=eq.${ORDER}`, { headers: H });
  const rows = await q.json();
  const o = rows?.[0];
  const st = o ? JSON.stringify({ status: o.status, payment: o.payment_status ?? o.payment_state ?? null, updated: o.updated_at }) : `HTTP ${q.status} empty`;
  if (st !== last) { console.log(new Date().toISOString().slice(11, 19), st); last = st; }
  if (o && /paid|succeeded/i.test(`${o.status} ${o.payment_status ?? ""}`)) { console.log("PAID confirmed"); break; }
  await new Promise((rr) => setTimeout(rr, 15_000));
}
console.log("final:", last);
