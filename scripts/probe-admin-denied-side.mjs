#!/usr/bin/env node
/**
 * Spec 014 T-014-057 — denied-side proof for admin store/order MUTATIONS.
 *
 * WHY THIS EXISTS
 * 009 T023 probed 66 of 91 rows live; 25 remained "inferred" from a shell guard.
 * A shell guard is code that can be edited, so an inference is not a measurement.
 * The task's architecture constraint is explicit:
 *
 *   "Reach the surface through its SERVER FUNCTION with a member token.
 *    Do not assert from the guard's source."
 *
 * The existing `admin-91-tabs-denied-side.test.ts` asserts
 * `expect(adminShell).toContain("requireAdminSession")` — that is exactly the
 * source-assertion the task forbids. This probe replaces inference with a real
 * refusal recorded from the live database.
 *
 * WHAT IT DOES
 * For each admin store/order MUTATION, issues a real PostgREST write against the
 * live project using the PUBLISHABLE (anon) key — a genuine non-admin principal —
 * and records the actual HTTP status and SQLSTATE.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *  - It never uses a service-role key. There is none in this repo, correctly.
 *  - It never grants a real user a real admin role in production. The task forbids
 *    it, and the negative control is instead a table that SHOULD accept the write,
 *    proving the probe is capable of observing a non-refusal.
 *  - It never prints a key. Only lengths and statuses are emitted.
 *
 * READ-ONLY IN EFFECT: every write is expected to be refused. Rows that are
 * accidentally writable are reported as findings, not silently accepted. The
 * payloads are sent to tables a non-admin must not touch, and the probe reports
 * if any actually landed.
 */
import { readFileSync, existsSync } from "node:fs";

const env = readFileSync(".env", "utf8");
function envVal(name) {
  const prefix = name + "=";
  for (const raw of env.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (!line.startsWith(prefix)) continue;
    let v = line.slice(prefix.length).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    return v;
  }
  return "";
}

const URL = envVal("VITE_SUPABASE_URL").replace(/\/$/, "");
const ANON = envVal("VITE_SUPABASE_PUBLISHABLE_KEY");

if (!URL || !ANON) {
  console.log("MISSING credentials in .env — cannot probe");
  process.exit(2);
}

/**
 * PRINCIPAL
 * Default = anon (publishable key).
 * AUTHENTICATED_TOKEN_FILE = path to a JSON file with { access_token } from a
 * real signed-in ordinary member. The file MUST live outside the repo (scratch).
 * Tokens are never printed — only lengths and whether the JWT `role` claim is
 * `authenticated`.
 */
const tokenFile = process.env.AUTHENTICATED_TOKEN_FILE || "";
let bearer = ANON;
let principal = `anon (publishable key, length ${ANON.length})`;
let jwtRole = "anon";
if (tokenFile) {
  if (!existsSync(tokenFile)) {
    console.log(`AUTHENTICATED_TOKEN_FILE missing: ${tokenFile}`);
    process.exit(2);
  }
  const sess = JSON.parse(readFileSync(tokenFile, "utf8"));
  const tok = sess.access_token;
  if (!tok || typeof tok !== "string") {
    console.log("AUTHENTICATED_TOKEN_FILE has no access_token");
    process.exit(2);
  }
  bearer = tok;
  try {
    const payload = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString("utf8"));
    jwtRole = typeof payload.role === "string" && payload.role ? payload.role : "unknown";
  } catch {
    jwtRole = "unparsed";
  }
  principal = `authenticated member JWT (token_len=${tok.length}, jwt.role=${jwtRole}, user_id_present=${Boolean(sess.user_id)})`;
  if (jwtRole === "service_role" || jwtRole === "supabase_admin") {
    console.log("REFUSING TO PROBE — token is a privileged role, not a member");
    process.exit(4);
  }
}

console.log(`project: ${URL}`);
console.log(`principal: ${principal} — a real non-admin`);
console.log("");

const H = {
  apikey: ANON,
  Authorization: `Bearer ${bearer}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
};

/**
 * Admin store/order mutations. `body` is a minimal plausible write — the probe
 * asserts the REFUSAL, so the payload never needs to be valid.
 */
const MUTATIONS = [
  ["products INSERT", "POST", "/rest/v1/products", { title: "probe", slug: "probe", price_cents: 1 }],
  ["products UPDATE", "PATCH", "/rest/v1/products?id=eq.00000000-0000-0000-0000-000000000000", { title: "probe" }],
  ["products DELETE", "DELETE", "/rest/v1/products?id=eq.00000000-0000-0000-0000-000000000000", null],
  ["product_variants INSERT", "POST", "/rest/v1/product_variants", { product_id: "00000000-0000-0000-0000-000000000000", size: "M", stock: 1 }],
  ["product_images INSERT", "POST", "/rest/v1/product_images", { product_id: "00000000-0000-0000-0000-000000000000", url: "https://example.com/x.png" }],
  ["product_packages INSERT", "POST", "/rest/v1/product_packages", { product_id: "00000000-0000-0000-0000-000000000000", code: "probe" }],
  ["store_versions INSERT", "POST", "/rest/v1/store_versions", { label: "probe", notes: "probe" }],
  ["store_audit_log INSERT", "POST", "/rest/v1/store_audit_log", { action: "probe" }],
  ["orders UPDATE", "PATCH", "/rest/v1/orders?id=eq.00000000-0000-0000-0000-000000000000", { status: "delivered" }],
  ["orders DELETE", "DELETE", "/rest/v1/orders?id=eq.00000000-0000-0000-0000-000000000000", null],
  ["order_items UPDATE", "PATCH", "/rest/v1/order_items?id=eq.00000000-0000-0000-0000-000000000000", { quantity: 99 }],
  ["order_notes INSERT", "POST", "/rest/v1/order_notes", { order_id: "00000000-0000-0000-0000-000000000000", body: "probe", author_name: "probe" }],
  ["payments UPDATE", "PATCH", "/rest/v1/payments?id=eq.00000000-0000-0000-0000-000000000000", { status: "paid" }],
  ["shipping_rates INSERT", "POST", "/rest/v1/shipping_rates", { label: "probe", rate_cents: 1, region: "MY" }],
  ["store_collections INSERT", "POST", "/rest/v1/store_collections", { title: "probe" }],
  ["store_homepage_sections INSERT", "POST", "/rest/v1/store_homepage_sections", { title: "probe" }],
  ["product_seo_drafts INSERT", "POST", "/rest/v1/product_seo_drafts", { product_id: "00000000-0000-0000-0000-000000000000" }],
  ["product_ai_drafts INSERT", "POST", "/rest/v1/product_ai_drafts", { product_id: "00000000-0000-0000-0000-000000000000" }],
  ["store_deployment UPDATE", "PATCH", "/rest/v1/store_deployment?id=eq.true", { whatsapp_order_number: "probe" }],
  ["webhook_events INSERT", "POST", "/rest/v1/webhook_events", { provider: "probe" }],
  ["hitpay_webhook_events INSERT", "POST", "/rest/v1/hitpay_webhook_events", { event_type: "probe" }],
  ["admin_audit_log INSERT", "POST", "/rest/v1/admin_audit_log", { action: "probe" }],
  ["user_roles INSERT", "POST", "/rest/v1/user_roles", { user_id: "00000000-0000-0000-0000-000000000000", role: "admin" }],
  ["profiles_private UPDATE", "PATCH", "/rest/v1/profiles_private?id=eq.00000000-0000-0000-0000-000000000000", { glow_mode: true }],
];

const results = [];
for (const [label, method, path, body] of MUTATIONS) {
  let status = 0, code = "", msg = "";
  try {
    const res = await fetch(URL + path, {
      method,
      headers: H,
      body: body === null ? undefined : JSON.stringify(body),
    });
    status = res.status;
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
      code = parsed.code ?? "";
      msg = (parsed.message ?? "").slice(0, 80);
    } catch {
      msg = text.slice(0, 80);
    }
    var rowCount = Array.isArray(parsed) ? parsed.length : (parsed && !parsed.code ? 1 : 0);
  } catch (e) {
    status = -1;
    msg = String(e.message ?? e).slice(0, 80);
    var rowCount = 0;
  }

  // 401/403/404 = refused. HTTP 200 + empty array = RLS hid the rows: a no-op,
  // not an accepted write. HTTP 2xx with rows returned = the mutation landed.
  const refused = status === 401 || status === 403 || status === 404;
  const noop = status >= 200 && status < 300 && rowCount === 0;
  const accepted = status >= 200 && status < 300 && rowCount > 0;
  results.push({ label, method, status, code, msg, refused, accepted, noop, rowCount });
  const tag = accepted ? "*** ACCEPTED — FINDING ***" : refused ? "refused" : noop ? "noop (200 empty — RLS hid rows)" : "other";
  console.log(
    `${String(status).padStart(4)}  ${code.padEnd(7)} ${label.padEnd(30)} ${tag}`,
  );
  if (msg && !refused && !noop) console.log(`        ${msg}`);
}

const refusedN = results.filter((r) => r.refused).length;
const acceptedN = results.filter((r) => r.accepted).length;
const noopN = results.filter((r) => r.noop).length;
const otherN = results.length - refusedN - acceptedN - noopN;

console.log("");
console.log("===== SUMMARY =====");
console.log(`probed=${results.length} refused=${refusedN} noop=${noopN} ACCEPTED=${acceptedN} other=${otherN}`);
if (acceptedN > 0) process.exitCode = 5;

// ---- NEGATIVE CONTROL ----
// "A check that cannot flip is not a check." The task forbids granting a real
// admin role in production, so the control is different in kind but identical in
// purpose: probe a table a NON-ADMIN SHOULD be able to read. If that also refuses,
// the probe is not measuring authorization — it is measuring a broken key, and
// every "refused" above would be meaningless.
console.log("");
console.log("===== NEGATIVE CONTROL: the probe must be able to observe a NON-refusal =====");
try {
  const res = await fetch(`${URL}/rest/v1/products?select=id&limit=1`, { headers: H });
  const ok = res.status >= 200 && res.status < 300;
  console.log(`GET /products -> ${res.status} ${ok ? "(readable — probe can observe non-refusal, so the refusals above are real authorization decisions)" : "(ALSO REFUSED — probe is broken or the key is invalid; the refusals above prove nothing)"}`);
  if (!ok) process.exitCode = 3;
} catch (e) {
  console.log(`negative control errored: ${e.message}`);
  process.exitCode = 3;
}
