/**
 * DEFINITIVE live cutover-state probe. Read-only, anon key.
 * Evidence class: LIVE_DB.
 *
 * Methodology notes (why earlier naive probes lied):
 *  - PostgREST parses the select column list BEFORE grant checks. So:
 *      42501/401 on ?select=real,columns  => columns EXIST, grants refused (by design)
 *      42703 naming a column               => that column does NOT exist
 *      PGRST205                            => table/view does not exist
 *  - RPCs with typed args return PGRST202 "without parameters" when called with
 *    an empty/incorrect body even if the function exists. Call with the exact
 *    typed-arg shape (nulls) — a 401/42501 then proves existence + locked-down
 *    EXECUTE, which is precisely what these migrations enforce.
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
  let body = null; try { body = await res.json(); } catch {}
  return { status: res.status, body };
}
async function rpc(fn, args) {
  const res = await fetch(`${S}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...H, "Content-Type": "application/json" },
    body: JSON.stringify(args), signal: AbortSignal.timeout(20000),
  });
  let body = null; try { body = await res.json(); } catch {}
  return { status: res.status, body };
}
const colMissing = (r, col) => r.status === 400 && r.body?.code === "42703" && new RegExp(`column[^]*${col}`, "i").test(r.body?.message ?? "");
const denied = (r) => r.status === 401 || r.status === 403;

const out = [];
const row = (id, probe, verdict, detail) => { out.push({ id, probe, verdict, detail }); console.log(`${verdict.padEnd(20)} ${id.padEnd(30)} ${detail}`); };

// STEP 1 — orders.commerce_quote column + commerce_welcome_claims table (RLS-locked)
{
  const bad = await rest("orders?select=id,zzz_probe&limit=1"); // establishes 42703 baseline for missing col
  const good = await rest("orders?select=id,commerce_quote,reservation_expires_at&limit=1");
  const wc = await rest("commerce_welcome_claims?select=user_id,order_id,claimed_at&limit=1");
  const ordersCols = !colMissing(good, "commerce_quote") && (denied(good) || good.status === 200);
  const wcExists = denied(wc) || wc.status === 200;
  row("step1", "commerce_quote_snapshot", ordersCols && wcExists ? "APPLIED" : "NOT-APPLIED",
    `orders cols: HTTP ${good.status}; welcome_claims: HTTP ${wc.status}`);
}

// STEP 2 — store_payment_attempts table (grants revoked) + begin_store_payment_attempt RPC (EXECUTE revoked)
{
  const t = await rest("store_payment_attempts?select=order_id,mode,attempt_token,state&limit=1");
  const fn = await rpc("begin_store_payment_attempt", { _order_id: null, _mode: null, _quote_hash: null });
  const table = denied(t) || t.status === 200;
  const rpcLocked = denied(fn);
  row("step2", "store_payment_attempts", table && rpcLocked ? "APPLIED" : "NOT-APPLIED",
    `table HTTP ${t.status}; rpc HTTP ${fn.status} (${rpcLocked ? "EXECUTE denied — by design" : "NOT LOCKED"})`);
}

// STEP 3 — unscoped campaign scoped + reserve fns exist (EXECUTE revoked)
{
  const tiers = await rest("store_volume_tiers?select=product_id,active&limit=10");
  const unscoped = tiers.status === 200 ? (tiers.body ?? []).filter((x) => x.product_id === null).length : -1;
  const rcq = await rpc("reserve_commerce_quote_stock", { _order_id: null, _quote: null });
  const rel = await rpc("release_expired_reservations", {});
  const scopedOk = unscoped === 0;
  const fnsOk = denied(rcq) && denied(rel);
  row("step3", "commerce_inventory_scope", scopedOk && fnsOk ? "APPLIED" : "NOT-APPLIED",
    `unscoped rows=${unscoped}; reserve rpc HTTP ${rcq.status}; release rpc HTTP ${rel.status}`);
}

// STEP 4 — 4 public views readable + raw tables locked
{
  const v = {};
  for (const vw of ["store_public_products", "store_public_product_images", "store_public_product_variants", "store_public_product_packages"]) {
    const r = await rest(`${vw}?select=id&limit=1`);
    v[vw] = r.status;
  }
  const p = await rest("products?select=*&limit=1");
  const pv = await rest("product_variants?select=*&limit=1");
  const viewsOk = Object.values(v).every((s) => s === 200);
  const rawLocked = denied(p) && denied(pv);
  row("step4", "products_public_read_anon", viewsOk && rawLocked ? "APPLIED" : "NOT-APPLIED",
    `${Object.entries(v).map(([k, s]) => `${k.split("store_public_")[1]}:${s}`).join(" ")}; products:${p.status} variants:${pv.status}`);
}

// STEP 5 — sports/clubs/sponsors anon ROW reads
{
  const sp = await rest("sports?select=id,name&limit=3");
  const cl = await rest("clubs?select=id,name&limit=3");
  const so = await rest("sponsors?select=id,active&limit=3");
  const has = (r) => r.status === 200 && (r.body ?? []).length > 0;
  const n = [has(sp), has(cl), has(so)].filter(Boolean).length;
  row("step5", "public_read_sports_clubs", n === 3 ? "APPLIED" : n > 0 ? "PARTIALLY_APPLIED" : "NOT-APPLIED",
    `sports=${sp.status}/${sp.body?.length ?? "-"} clubs=${cl.status}/${cl.body?.length ?? "-"} sponsors=${so.status}/${so.body?.length ?? "-"}`);
}

// STEP 6 — barakah retire: UNDETERMINED by design (empty body proves nothing). Record table state.
{
  const g = await rest("store_gwp_offers?select=id,active&limit=5");
  row("step6", "retire_barakah_offer", "UNDETERMINED", `store_gwp_offers HTTP ${g.status} rows=${g.body?.length ?? "-"} — idempotent/optional per runbook`);
}

// DRAFT 1 — w3 clubs guest directory (sports+clubs anon)
{
  const sp = await rest("sports?select=id&limit=3");
  const cl = await rest("clubs?select=id&limit=3");
  const v = (sp.body ?? []).length > 0 && (cl.body ?? []).length > 0 ? "APPLIED" : "NOT-APPLIED";
  row("draft1", "w3_clubs_guest_directory", v, `sports rows=${sp.body?.length ?? "-"}, clubs rows=${cl.body?.length ?? "-"}`);
}

// DRAFT 2 — membership lifecycle history RPC (typed-arg probe)
{
  const fn = await rpc("record_membership_lifecycle_event", { _user_id: null, _membership_id: null, _event_type: null, _from_tier: null, _to_tier: null, _note: null });
  const v = fn.status === 404 ? "NOT-APPLIED" : denied(fn) || fn.status === 200 ? "APPLIED" : "UNKNOWN";
  row("draft2", "membership_lifecycle_history", v, `rpc HTTP ${fn.status} ${JSON.stringify(fn.body).slice(0, 90)}`);
}

// DRAFT 3 — my_billing_history RPC
{
  const fn = await rpc("my_billing_history", { _limit: 5 });
  const v = fn.status === 404 ? "NOT-APPLIED" : denied(fn) || fn.status === 200 ? "APPLIED" : "UNKNOWN";
  row("draft3", "member_billing_history", v, `rpc HTTP ${fn.status} ${JSON.stringify(fn.body).slice(0, 90)}`);
}

// Context — session sport embed resolution (the visible damage step5 fixed)
{
  const s = await rest("sessions?select=id,sports(name)&limit=2");
  const resolved = (s.body ?? []).some((x) => x.sports?.name);
  row("ctx", "session sport embed", resolved ? "RESOLVED" : "BROKEN", `HTTP ${s.status}`);
}

const report = { at: new Date().toISOString(), evidence: "LIVE_DB read-only anon PostgREST", probes: out };
fs.writeFileSync(path.join(repo, "reports/cutover-live-audit-2026-09-09.json"), JSON.stringify(report, null, 2) + "\n");
console.log("\nwritten: reports/cutover-live-audit-2026-09-09.json");
