/**
 * Live anonymous PostgREST probe of the commerce migration state, per
 * APPLY-ORDER-VERIFIED.md section 3. Read-only. Determines which of the six
 * canonical commerce migrations are genuinely applied in production by
 * probing the objects each one creates. Prints one verdict per step.
 *
 * Evidence class: LIVE_DB (read-only, anon key).
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const env = fs.readFileSync(path.join(repo, ".env"), "utf8");
const pick = (re) => { const m = env.match(re); if (!m) throw new Error("env missing: " + re); return m[1]; };
const S = pick(/VITE_SUPABASE_URL="([^"]+)"/);
const K = pick(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/);

const H = { apikey: K, Authorization: `Bearer ${K}` };
async function rest(pathname) {
  const res = await fetch(`${S}/rest/v1/${pathname}`, { headers: H, signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}
async function rpc(fn, args = {}) {
  const res = await fetch(`${S}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...H, "Content-Type": "application/json" },
    body: JSON.stringify(args), signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const out = [];
const row = (step, probe, verdict, detail) => { out.push({ step, probe, verdict, detail }); console.log(`${verdict.padEnd(9)} ${step} — ${probe} :: ${detail}`); };

// Step 1: commerce_quote_snapshot → orders.quote_snapshot column exists
{
  const bad = await rest("orders?select=id,quote_snapshot&limit=1");
  const plain = await rest("orders?select=id&limit=1");
  if (bad.status === 400 && /quote_snapshot does not exist|42703/i.test(JSON.stringify(bad.body)))
    row(1, "orders.quote_snapshot", "NOT-APPLIED", "orders.id exists, but quote_snapshot column absent (42703)");
  else if (bad.status === 200 || bad.status === 401)
    row(1, "orders.quote_snapshot", "APPLIED", `column selectable (HTTP ${bad.status}; 401 = RLS refusing anon row reads, column exists)`);
  else
    row(1, "orders.quote_snapshot", "UNKNOWN", `plain HTTP ${plain.status}, col-probe HTTP ${bad.status} ${JSON.stringify(bad.body).slice(0, 120)}`);
}

// Step 2: store_payment_attempts table
{
  const r = await rest("store_payment_attempts?select=id&limit=1");
  if (r.status === 200) row(2, "store_payment_attempts", "APPLIED", `table readable (anon) — ${JSON.stringify(r.body).slice(0, 80)}`);
  else if (r.status === 404) row(2, "store_payment_attempts", "NOT-APPLIED", "PGRST205 table does not exist");
  else row(2, "store_payment_attempts", "UNKNOWN", `HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
}

// Step 3: commerce_inventory_scope — store_volume_tiers scoped = no unscoped campaign
{
  const r = await rest("store_volume_tiers?select=product_id&product_id=is.null&limit=5");
  if (r.status === 200) {
    const unscoped = (r.body ?? []).filter((x) => x.product_id === null).length;
    if (unscoped === 0) row(3, "store_volume_tiers scope", "APPLIED", "no unscoped campaign rows visible to anon");
    else row(3, "store_volume_tiers scope", "NOT-APPLIED", `${unscoped} unscoped campaign row(s) still live`);
  } else row(3, "store_volume_tiers scope", "UNKNOWN", `HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
}

// Step 4: products_public_read_anon — store_public_products view readable, products NOT
{
  const v = await rest("store_public_products?select=id&limit=1");
  const p = await rest("products?select=id&limit=1");
  if (v.status === 200 && p.status === 404) row(4, "store_public_products / products", "APPLIED", `view 200 (${JSON.stringify(v.body).slice(0, 60)}), products PGRST ${p.status}`);
  else if (v.status === 404 && p.status === 200) row(4, "store_public_products / products", "NOT-APPLIED", `view missing (404), products still anon-readable (HTTP ${p.status} ${JSON.stringify(p.body).slice(0, 60)})`);
  else row(4, "store_public_products / products", "UNKNOWN", `view HTTP ${v.status}, products HTTP ${p.status}`);
}

// Step 5: public_read_sports_clubs_sponsors — anon must see actual ROWS
{
  const sp = await rest("sports?select=id&limit=3");
  const cl = await rest("clubs?select=id&limit=3");
  const so = await rest("sponsors?select=id&limit=3");
  const has = (r) => r.status === 200 && Array.isArray(r.body) && r.body.length > 0;
  const all = has(sp) && has(cl) && has(so);
  row(5, "sports/clubs/sponsors anon rows", all ? "APPLIED" : "NOT-APPLIED",
    `sports=${sp.status}/${sp.body?.length ?? "?"} clubs=${cl.status}/${cl.body?.length ?? "?"} sponsors=${so.status}/${so.body?.length ?? "?"} (200/0 = policy missing)`);
}

// Step 6: retire_barakah_commercial_offer — UNDETERMINED by design (empty body proves nothing)
{
  const g = await rest("store_gwp_offers?select=id&limit=1");
  row(6, "store_gwp_offers (barakah retire)", "UNDETERMINED", `probe HTTP ${g.status} — runbook: idempotent, optional, goes last`);
}

// Bonus context: league_seasons sanity (already-applied baseline)
{
  const r = await rest("league_seasons?select=id&limit=3");
  row(0, "league_seasons baseline", r.status === 200 ? "APPLIED" : "UNKNOWN", `HTTP ${r.status}`);
}

console.log("\nJSON:");
console.log(JSON.stringify({ at: new Date().toISOString(), probes: out }, null, 2));
