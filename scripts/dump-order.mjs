// Dump the FULL order row for 22a49f6d (admin token) — look for payment
// URL/reference columns that reveal the sandbox payment state.
import fs from "node:fs";
const ORDER = "22a49f6d-8048-4c2e-b350-a1b92b30c372";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey: K, "Content-Type": "application/json" },
  body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
});
const { access_token } = await r.json();
const q = await fetch(`${S}/rest/v1/orders?select=*&id=eq.${ORDER}`, {
  headers: { apikey: K, Authorization: `Bearer ${access_token}` },
});
const rows = await q.json();
const o = rows[0];
for (const k of Object.keys(o)) {
  if (["id"].includes(k)) continue;
  const val = o[k];
  if (val === null || val === "") continue;
  console.log(`${k} = ${JSON.stringify(val).slice(0, 200)}`);
}
