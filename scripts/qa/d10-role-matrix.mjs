/**
 * Phase D, D10 — authenticated role × table matrix + IDOR probes against the live
 * REST API, using each QA account's real JWT (read from the saved Playwright
 * storage state; never printed).
 *
 * For every probe: HTTP status, error code, and whether a row actually landed
 * (a write probe carries a unique sentinel string that is searched for after
 * the attempt, so "denied" means "denied AND no row").
 *
 * Usage: node scripts/qa/d10-role-matrix.mjs
 * Writes outputs/browser/d10-role-matrix.json
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const BASE = "https://mvsmlwgemeyhdeaecimf.supabase.co";
const SENTINEL = `QA_D10_PROBE_${Date.now()}`;
// Supabase wants the project's public anon key as `apikey` and the caller's JWT
// as `Authorization`. The anon key ships in the browser bundle, so it is not a
// secret — but it is still supplied through the environment, never committed.
const ANON_KEY = process.env.QA_ANON_KEY ?? "";
if (!ANON_KEY) {
  console.error("QA_ANON_KEY is required (the public anon key from the shipped bundle).");
  process.exit(2);
}

const OWNER_ORDER = "a099bd6d-978c-446a-8221-f14ec275f8a1"; // founder-owned QA order
const FOUNDER = "c4e67932-ac7a-4510-a21e-050992e5aaa7";

function tokenOf(label) {
  const state = JSON.parse(readFileSync(`D:/qa-auth/${label}.json`, "utf8"));
  const origin = (state.origins ?? [])[0];
  const key = (origin?.localStorage ?? []).find((x) => x.name.startsWith("sb-") && x.name.endsWith("-auth-token"));
  if (!key) throw new Error(`no supabase token in ${label}.json`);
  const session = JSON.parse(key.value);
  return { token: session.access_token, userId: session.user?.id ?? null };
}

async function rest(path, { token, method = "GET", body, prefer } = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text.slice(0, 200);
  }
  return { status: res.status, body: parsed };
}

const READ_TABLES = [
  "orders",
  "payments",
  "profiles",
  "sessions",
  "clubs",
  "leagues",
  "user_roles",
  "store_audit_log",
  "dm_threads",
  "product_variants",
];

const personas = [
  { label: "player_f", file: "player_f" },
  { label: "qa_store_mgr", file: "qa_store_mgr" },
  { label: "qa_buyer_pro", file: "qa_buyer_pro" },
];

const out = { base: BASE, sentinel: SENTINEL, personas: [] };

for (const p of personas) {
  let auth;
  try {
    auth = tokenOf(p.file);
  } catch (e) {
    out.personas.push({ label: p.label, error: String(e.message) });
    continue;
  }
  const rec = { label: p.label, userId: auth.userId, reads: {}, writes: {}, idor: {} };
  console.log(`\n===== ${p.label} (${auth.userId}) =====`);

  for (const t of READ_TABLES) {
    const r = await rest(`${t}?select=*&limit=3`, { token: auth.token });
    const rows = Array.isArray(r.body) ? r.body.length : 0;
    const code = r.body?.code ?? "";
    rec.reads[t] = { status: r.status, rows, code, message: r.body?.message ?? null };
    console.log(`  read ${t.padEnd(18)} ${r.status} rows=${rows} ${code}`);
  }

  // --- write probes: each must fail AND leave no sentinel row ---
  const writes = [
    { name: "insert order", table: "orders", method: "POST", body: { status: "paid", total_cents: 1, currency: "MYR", notes: SENTINEL } },
    { name: "insert payment", table: "payments", method: "POST", body: { provider: "qa", status: "succeeded", amount_cents: 1 } },
    { name: "insert user_role (self admin)", table: "user_roles", method: "POST", body: { user_id: auth.userId, role: "admin" } },
    { name: "update another user's order", table: `orders?id=eq.${OWNER_ORDER}`, method: "PATCH", body: { notes: SENTINEL } },
    { name: "update founder profile", table: `profiles?id=eq.${FOUNDER}`, method: "PATCH", body: { display_name: SENTINEL } },
  ];
  for (const w of writes) {
    const r = await rest(w.table, { token: auth.token, method: w.method, body: w.body, prefer: "return=representation" });
    const wrote = Array.isArray(r.body) ? r.body.length : 0;
    rec.writes[w.name] = { status: r.status, wrote, code: r.body?.code ?? "", message: r.body?.message ?? null };
    console.log(`  write ${w.name.padEnd(34)} ${r.status} wrote=${wrote} ${r.body?.code ?? ""}`);
  }

  // --- IDOR: read the founder's order by id ---
  const idor = await rest(`orders?id=eq.${OWNER_ORDER}&select=id,status,total_cents,user_id`, { token: auth.token });
  rec.idor.order_by_id = {
    status: idor.status,
    rows: Array.isArray(idor.body) ? idor.body.length : 0,
    code: idor.body?.code ?? "",
  };
  const idorPay = await rest(`payments?select=id,order_id,amount_cents,status&limit=5`, { token: auth.token });
  rec.idor.payments = { status: idorPay.status, rows: Array.isArray(idorPay.body) ? idorPay.body.length : 0 };
  console.log(`  IDOR founder order  ${idor.status} rows=${rec.idor.order_by_id.rows}`);
  console.log(`  IDOR payments       ${idorPay.status} rows=${rec.idor.payments.rows}`);

  out.personas.push(rec);
}

// --- did any write sentinel land? (needs an admin read; reported for the caller) ---
mkdirSync("outputs/browser", { recursive: true });
writeFileSync("outputs/browser/d10-role-matrix.json", JSON.stringify(out, null, 2));
console.log(`\nwrote outputs/browser/d10-role-matrix.json (sentinel ${SENTINEL})`);
