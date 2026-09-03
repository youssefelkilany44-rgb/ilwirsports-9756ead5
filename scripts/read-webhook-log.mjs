// Read webhook log rows for today (admin token, read-only).
import fs from "node:fs";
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
const H = { apikey: K, Authorization: `Bearer ${access_token}` };
for (const t of ["webhook_logs", "hitpay_webhook_events", "store_audit_log"]) {
  const q = await fetch(`${S}/rest/v1/${t}?select=*&order=created_at.desc&limit=5`, { headers: H });
  console.log(`--- ${t}: HTTP ${q.status}`);
  if (!q.ok) continue;
  const rows = await q.json();
  for (const x of rows) {
    console.log(JSON.stringify(x).slice(0, 280));
  }
}
