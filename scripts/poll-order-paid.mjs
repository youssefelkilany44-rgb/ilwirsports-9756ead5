// Poll order 22a49f6d status until paid (or timeout), via member + admin reads.
import fs from "node:fs";
const ORDER = "22a49f6d-8048-4c2e-b350-a1b92b30c372";
const v = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];
async function token(section) {
  const m = v.match(new RegExp(`${section}[^\\n]*\\n- email: ([^\\n]+)\\n- password: ([^\\n]+)`));
  const r = await fetch(`${S}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: K, "Content-Type": "application/json" },
    body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
  });
  return (await r.json()).access_token;
}
const adminTok = await token("## Admin");
const deadline = Date.now() + 240_000;
let last = "";
while (Date.now() < deadline) {
  const q = await fetch(
    `${S}/rest/v1/orders?select=id,status,payment_status,total_cents,created_at&id=eq.${ORDER}`,
    { headers: { apikey: K, Authorization: `Bearer ${adminTok}` } },
  );
  const rows = await q.json();
  const st = rows?.[0] ? `${rows[0].status}/${rows[0].payment_status}` : "not-visible";
  if (st !== last) { console.log(new Date().toISOString().slice(11, 19), "order status:", st, "total:", rows?.[0]?.total_cents); last = st; }
  if (/paid|succeeded/i.test(st)) { console.log("PAID confirmed"); break; }
  await new Promise((r) => setTimeout(r, 15_000));
}
console.log("final:", last);
