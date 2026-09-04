// S-G02/S-G03 status check: are the 4 probe orders still pending? If the
// webhook URL got configured (S-G02 unblocked) they may have gone paid; if
// the sweep cron fires (S-G03), long-pending orders should show it.
import fs from "node:fs";
const IDS = [
  "22a49f6d-8048-4c2e-b350-a1b92b30c372",
  "55dd22bc-706f-4123-8485-b0aa648125fb",
];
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
for (const id of IDS) {
  const q = await fetch(`${S}/rest/v1/orders?select=id,status,updated_at,created_at&id=eq.${id}`, { headers: H });
  console.log(id.slice(0, 8), JSON.stringify(await q.json()));
}
// any orders touched recently at all? (cron evidence)
const recent = await fetch(
  `${S}/rest/v1/orders?select=id,status,updated_at&order=updated_at.desc&limit=5`,
  { headers: H },
);
console.log("most-recently-updated orders:", JSON.stringify(await recent.json()).slice(0, 500));
