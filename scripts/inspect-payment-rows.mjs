// Inspect payment-side rows for order 22a49f6d (member + admin reads).
import fs from "node:fs";
const ORDER = "22a49f6d-8048-4c2e-b350-a1b92b30c372";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
async function tok(section) {
  const m = v.match(new RegExp(`${section}[^\\n]*\\n- email: ([^\\n]+)\\n- password: ([^\\n]+)`));
  const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: K, "Content-Type": "application/json" },
    body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
  });
  return (await r.json()).access_token;
}
const adminTok = await tok("## Admin");
const H = { apikey: K, Authorization: `Bearer ${adminTok}` };
for (const t of ["payments", "store_payments", "order_payments", "hitpay_payments", "payment_intents"]) {
  const q = await fetch(`${S}/rest/v1/${t}?select=*&limit=3`, { headers: H });
  console.log(t, "-> HTTP", q.status);
  if (q.ok) {
    const rows = await q.json();
    const mine = rows.filter((x) => JSON.stringify(x).includes(ORDER.slice(0, 8)));
    console.log(`   rows=${rows.length} matching-order=${mine.length}`, mine.length ? JSON.stringify(mine[0]).slice(0, 300) : "");
  }
}
// order row full detail via admin
const o = await fetch(`${S}/rest/v1/orders?select=*&id=eq.${ORDER}`, { headers: H });
console.log("order via admin:", o.status, JSON.stringify(await o.json()).slice(0, 400));
