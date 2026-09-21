#!/usr/bin/env node
/**
 * Spec 014 T-014-059 — authenticated-member denied-side COMPLETION (FR-247 / SC-226).
 *
 * WHY THIS EXISTS
 * T-014-057 probed 24 admin store/order mutations. delta-a2 §7 T-014-059 requires
 * the SAME authenticated principal across the REMAINING 25 INFERRED rows of the
 * 91-tab matrix, plus at least one genuine `useServerFn` authorization round trip
 * — because PostgREST alone never exercises the server-function path (those run
 * with the service role and must do their own `assertStaff`).
 *
 * The 25 inferred rows are the ones 009 T023 could not probe because they have
 * "no direct table — server-fn/service-role path". This probe reaches them the
 * only honest way: through their real server functions and their real tables.
 *
 * INVARIANTS (delta-a2 §7, binding)
 *  - A missing/expired token is a SKIP, never a pass. PGRST303 (JWT expired) is
 *    reported as EXPIRED and aborts — it is not a refusal.
 *  - `200 + []` is a NO-OP (RLS hid the rows), not an acceptance.
 *  - A schema error (PGRST204 / PGRST205 / 22P02 / PGRST202 / 42703 / 42P01) is
 *    a SCHEMA error, never an authorization decision. False refusals have already
 *    been produced three times in this spec by counting these.
 *  - The probe never prints a token or key. Only lengths and statuses.
 *
 * PRINCIPAL
 *  AUTHENTICATED_TOKEN_FILE = JSON {access_token, user_id} for a real signed-in
 *  ordinary member, living OUTSIDE the repo.
 *
 * USAGE
 *  node scripts/probe-admin-denied-side-25.mjs                 # anon
 *  AUTHENTICATED_TOKEN_FILE=... node scripts/...               # member
 */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const env = readFileSync(".env", "utf8");
function envVal(name) {
  const prefix = name + "=";
  for (const raw of env.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (!line.startsWith(prefix)) continue;
    let v = line.slice(prefix.length).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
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

const tokenFile = process.env.AUTHENTICATED_TOKEN_FILE || "";
let bearer = ANON;
let jwtRole = "anon";
let principal = `anon (publishable key, length ${ANON.length})`;
if (tokenFile) {
  if (!existsSync(tokenFile)) {
    console.log(`SKIP — AUTHENTICATED_TOKEN_FILE missing: ${tokenFile}`);
    process.exit(2);
  }
  const sess = JSON.parse(readFileSync(tokenFile, "utf8"));
  const tok = sess.access_token;
  if (!tok || typeof tok !== "string") {
    console.log("SKIP — AUTHENTICATED_TOKEN_FILE has no access_token");
    process.exit(2);
  }
  bearer = tok;
  let payload = {};
  try {
    payload = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString("utf8"));
    jwtRole = typeof payload.role === "string" && payload.role ? payload.role : "unknown";
  } catch {
    jwtRole = "unparsed";
  }
  if (jwtRole === "service_role" || jwtRole === "supabase_admin") {
    console.log("REFUSING TO PROBE — token is a privileged role, not a member");
    process.exit(4);
  }
  // Pre-flight: an expired token makes EVERY probe a false refusal.
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp <= now) {
    console.log(`ABORT — member JWT EXPIRED ${now - payload.exp}s ago. Refusals would be meaningless.`);
    process.exit(3);
  }
  principal = `authenticated member JWT (token_len=${tok.length}, jwt.role=${jwtRole}, exp_in=${typeof payload.exp === "number" ? payload.exp - now : "?"}s)`;
}

console.log(`project: ${URL}`);
console.log(`principal: ${principal} — a real non-admin`);
console.log("");

const DEPLOYED = process.env.DEPLOYED_ORIGIN || "https://ilwirsports.app";
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

/* ------------------------------------------------------------------ *
 * 1. The 25 INFERRED rows: each one's real server function, called with a
 *    VALID payload so the input validator passes and the AUTHORIZATION guard
 *    is what answers. An invalid payload returns a validation error, which
 *    looks like a refusal but is not an authorization decision.
 * ------------------------------------------------------------------ */
const ZERO = "00000000-0000-0000-0000-000000000000";
const SERVER_FN_ROWS = [
  ["admin.audit-log.tsx", "src/lib/admin/login-audit.functions.ts", "listAdminAuditLog", { limit: 5 }],
  ["admin.auth-email-diagnostics.tsx", "src/lib/admin/auth-email-diagnostics.functions.ts", "getAuthEmailDiagnostics", {}],
  ["admin.email-domains.tsx", "src/lib/email/dual-domain-health.functions.ts", "getMailDomainStats", { windowHours: 168 }],
  ["admin.email-health.tsx", "src/lib/admin/email-send-failures.functions.ts", "listEmailAlerts", {}],
  ["admin.email-health.tsx", "src/lib/admin/email-send-failures.functions.ts", "acknowledgeEmailAlert", { id: ZERO }],
  ["admin.onboarding-diagnostics.tsx", "src/lib/admin/onboarding-diagnostics.functions.ts", "checkDataApiGrants", {}],
  ["admin.onboarding-diagnostics.tsx", "src/lib/admin/onboarding-diagnostics.functions.ts", "checkOnboardingForUser", { userId: ZERO }],
  ["admin.reputation-verify.tsx", "src/lib/admin/reputation-verify.functions.ts", "verifyReputationParity", { userId: ZERO }],
  ["admin.security-findings.tsx", "src/lib/admin-security-findings.functions.ts", "listSecurityFindings", { findingsPage: 1, findingsPageSize: 5 }],
  ["admin.security-findings.tsx", "src/lib/admin-security-findings.functions.ts", "addSecurityFinding", { internal_id: "probe", scanner_name: "probe", severity: "low", title: "probe" }],
  ["admin.security-findings.tsx", "src/lib/admin-security-findings.functions.ts", "deleteSecurityFinding", { id: ZERO }],
  ["admin.session-edit-emails.tsx", "src/lib/admin/session-edit-events.functions.ts", "listSessionEditEvents", { limit: 5 }],
  ["admin.wishlist-alerts-preview.tsx", "src/lib/admin/wishlist-alert-preview.functions.ts", "renderWishlistAlertPreview", { kind: "back_in_stock" }],
  ["admin.wishlist-alerts-preview.tsx", "src/lib/admin/wishlist-alert-preview.functions.ts", "sendWishlistAlertPreview", { kind: "back_in_stock", recipientEmail: "probe@example.com" }],
  ["admin.xp-audit.tsx", "src/lib/admin/xp-audit.functions.ts", "getUserXpAudit", { userId: ZERO }],
  ["admin.xp-audit.tsx", "src/lib/admin/xp-audit.functions.ts", "backfillMissionXp", { userId: ZERO }],
  // T-014-055 negative control at the REAL boundary: the admin order console's
  // status mutation. A member must be refused by the handler's own staff gate,
  // not merely by RLS hiding rows.
  ["admin.orders.$id.tsx", "src/lib/admin.functions.ts", "updateOrderStatus", { id: ZERO, status: "delivered" }],
];

function fnId(filename, name) {
  return createHash("sha256")
    .update(`${filename}--${name}_createServerFn_handler`)
    .digest("hex");
}

/* ------------------------------------------------------------------ *
 * 2. The remaining inferred rows whose reach is PostgREST-direct.
 *    Table and column names are taken from src/integrations/supabase/types.ts
 *    (264 tables). A guessed name produces PGRST205, which is a schema error
 *    and NOT a refusal — that mistake has already caused false refusals here.
 * ------------------------------------------------------------------ */
const REST_ROWS = [
  ["admin.audit.tsx", "admin_audit_log INSERT", "POST", "/rest/v1/admin_audit_log", { action: "probe" }],
  ["admin.audit.tsx", "admin_audit_log DELETE", "DELETE", `/rest/v1/admin_audit_log?id=eq.${ZERO_UUID}`, null],
  ["admin.audit-log.tsx", "auth_event_log INSERT", "POST", "/rest/v1/auth_event_log", { event: "probe" }],
  ["admin.perf.tsx", "analytics_events INSERT (perf.*)", "POST", "/rest/v1/analytics_events", { name: "perf.image_load" }],
  ["admin.xp-audit.tsx", "xp_events INSERT", "POST", "/rest/v1/xp_events", { user_id: ZERO_UUID, amount: 999999, reason: "probe" }],
  ["admin.xp-audit.tsx", "xp_events UPDATE", "PATCH", `/rest/v1/xp_events?id=eq.${ZERO_UUID}`, { amount: 999999 }],
  ["admin.security-findings.tsx", "admin_security_findings INSERT", "POST", "/rest/v1/admin_security_findings", { internal_id: "probe", title: "probe", severity: "low" }],
  ["admin.security-findings.tsx", "admin_linter_warnings INSERT", "POST", "/rest/v1/admin_linter_warnings", { code: "probe", label: "probe" }],
  ["admin.email-health.tsx", "admin_email_alerts UPDATE", "PATCH", `/rest/v1/admin_email_alerts?id=eq.${ZERO_UUID}`, { acknowledged_at: new Date().toISOString() }],
  ["admin.email-health.tsx", "email_send_log INSERT", "POST", "/rest/v1/email_send_log", { recipient_email: "probe@example.com", status: "probe", template_name: "probe" }],
  ["admin.session-edit-emails.tsx", "session_change_log INSERT", "POST", "/rest/v1/session_change_log", { session_id: ZERO_UUID, field: "probe", summary: "probe" }],
  ["admin.invite-analytics.tsx", "admin_invites INSERT", "POST", "/rest/v1/admin_invites", { email: "probe@example.com", role: "admin", token: "probe-token" }],
  ["admin.notifications.tsx", "notification_campaigns INSERT", "POST", "/rest/v1/notification_campaigns", { body: "probe", campaign_type: "probe" }],
  ["admin.operations-coverage.tsx", "store_deployment UPDATE", "PATCH", "/rest/v1/store_deployment?id=eq.true", { whatsapp_order_number: "+60000000000" }],
  ["admin.leagues.tsx", "leagues INSERT", "POST", "/rest/v1/leagues", { name: "probe" }],
  ["admin.competitions.tsx", "tournaments INSERT", "POST", "/rest/v1/tournaments", { name: "probe" }],
  ["admin.wishlist-alerts-preview.tsx", "wishlist_alert_preview_audit INSERT", "POST", "/rest/v1/wishlist_alert_preview_audit", { action: "probe", kind: "probe" }],
  ["admin.seo-hub-qa.tsx", "coverage_reports INSERT", "POST", "/rest/v1/coverage_reports", { kind: "probe" }],
  ["admin.seo-scan.tsx", "gsc_snapshots INSERT", "POST", "/rest/v1/gsc_snapshots", { source: "probe", captured_for: new Date().toISOString() }],
  ["admin.seo-dispatch.tsx", "seo_finding_approvals INSERT", "POST", "/rest/v1/seo_finding_approvals", { finding_id: ZERO_UUID, approver_label: "probe" }],
  ["admin.prayer-tz-debug.tsx", "feature_flags UPDATE", "PATCH", `/rest/v1/feature_flags?key=eq.__probe__`, { enabled: true }],
  ["admin.perf.tsx", "mcp_tool_calls INSERT", "POST", "/rest/v1/mcp_tool_calls", { tool: "probe", ok: true }],
  ["admin.forgot-password.tsx", "profiles UPDATE (other user)", "PATCH", `/rest/v1/profiles?id=eq.${ZERO_UUID}`, { display_name: "probe" }],
  ["admin.reset-password.tsx", "profiles_private UPDATE (other user)", "PATCH", `/rest/v1/profiles_private?id=eq.${ZERO_UUID}`, { glow_mode: true }],
  ["admin.import-verify.tsx", "ai_call_config UPDATE", "PATCH", `/rest/v1/ai_call_config?id=eq.${ZERO_UUID}`, { voice: "probe" }],
  // T-014-055 negative control: the order status mutation the admin console
  // drives. A member must not be able to move ANY order's status.
  ["admin.orders.$id.tsx", "orders UPDATE (status)", "PATCH", `/rest/v1/orders?id=eq.${ZERO_UUID}`, { status: "delivered" }],
];

const SCHEMA_CODES = ["PGRST204", "PGRST205", "22P02", "PGRST202", "42703", "42P01", "PGRST203"];

const results = [];

/* ---- REST rows ---- */
const H = {
  apikey: ANON,
  Authorization: `Bearer ${bearer}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
};
for (const [surface, label, method, path, body] of REST_ROWS) {
  let status = 0, code = "", msg = "", rowCount = 0;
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
      msg = (parsed.message ?? "").slice(0, 90);
    } catch {
      msg = text.slice(0, 90);
    }
    rowCount = Array.isArray(parsed) ? parsed.length : parsed && !parsed.code ? 1 : 0;
  } catch (e) {
    status = -1;
    msg = String(e.message ?? e).slice(0, 90);
  }
  const schemaError = SCHEMA_CODES.includes(code);
  const expired = code === "PGRST303";
  // A refusal is a genuine authorization decision: 401 (RLS/anon), 403 (42501),
  // or 404 WITHOUT a schema code (PostgREST hides a table the role cannot see).
  const refused = !schemaError && !expired && (status === 401 || status === 403 || status === 404);
  const noop = !schemaError && !expired && status >= 200 && status < 300 && rowCount === 0;
  const accepted = !schemaError && !expired && status >= 200 && status < 300 && rowCount > 0;
  results.push({ kind: "rest", surface, label, status, code, refused, accepted, noop, schemaError, expired, msg });
  const tag = accepted
    ? "*** ACCEPTED — FINDING ***"
    : expired
      ? "JWT EXPIRED — not a refusal"
      : schemaError
        ? `SCHEMA ERROR (${code}) — not an authz decision`
        : refused
          ? "refused"
          : noop
            ? "noop (200 empty — RLS hid rows)"
            : "other";
  console.log(`${String(status).padStart(4)}  ${code.padEnd(8)} ${label.padEnd(36)} ${tag}`);
  if (msg && !refused && !noop && !schemaError && !expired) console.log(`        ${msg}`);
}

/* ---- server-function rows ---- */
console.log("");
console.log("===== SERVER-FUNCTION ROUND TRIP (the lane PostgREST never reaches) =====");
/**
 * The wire format is SEROVAL, not plain JSON. Sending plain JSON produces a
 * "Seroval Error (step: 3)" wrapper that LOOKS like a refusal but is a protocol
 * error — exactly the false-refusal class delta-a2 §7 warns about. Build the
 * real payload the client would send.
 */
async function serovalPayload(obj) {
  const { toJSONAsync } = await import("seroval");
  return JSON.stringify(await Promise.resolve(toJSONAsync(obj)));
}
for (const [surface, filename, name, args] of SERVER_FN_ROWS) {
  const id = fnId(filename, name);
  const url = `${DEPLOYED}/_serverFn/${id}`;
  let status = 0;
  let body = "";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-tsr-serverFn": "true",
        accept: "application/x-tss-framed, application/x-ndjson, application/json",
        apikey: ANON,
        Authorization: `Bearer ${bearer}`,
      },
      body: await serovalPayload({ data: args ?? {} }),
    });
    status = res.status;
    body = (await res.text()).slice(0, 500);
  } catch (e) {
    status = -1;
    body = String(e.message ?? e).slice(0, 200);
  }
  const lower = body.toLowerCase();
  // The deployed app wraps server-fn failures in a JSON fallback. A REFUSAL is
  // the guard's own message. A serialization/transient wrapper is neither.
  const guardRefusal =
    lower.includes("staff access required") ||
    lower.includes("unauthorized") ||
    lower.includes("forbidden") ||
    lower.includes("permission denied") ||
    lower.includes("admin access") ||
    lower.includes("not authorized");
  const transient = lower.includes("server_fn_transient_failure") || lower.includes("seroval");
  const httpRefusal = status === 401 || status === 403;
  const refused = httpRefusal || guardRefusal;

  // Decode the seroval envelope so a DATA LEAK is a finding, not "other".
  // Shape: {"t":10,...,"p":{"k":["result","error","context"],"v":[<result>,<error>,<ctx>]}}
  // A null error is {"t":2,"s":1}; a real error carries a message string.
  let leakedResult = false;
  let errorMessage = "";
  try {
    const env = JSON.parse(body);
    const tuple = env?.p?.v;
    if (Array.isArray(tuple) && tuple.length >= 2) {
      const errSlot = tuple[1];
      const resSlot = tuple[0];
      const errIsNull = errSlot && errSlot.t === 2;
      const resHasData = resSlot && (resSlot.t === 10 || resSlot.t === 9) && Array.isArray(resSlot.p?.k);
      if (errIsNull && resHasData) {
        leakedResult = true;
      } else if (!errIsNull && errSlot?.s?.message?.s) {
        errorMessage = String(errSlot.s.message.s).slice(0, 140);
      }
    }
  } catch {
    /* not a seroval envelope */
  }
  const accepted = leakedResult;
  results.push({
    kind: "serverfn",
    surface,
    label: name,
    id,
    status,
    refused,
    accepted,
    transient,
    leakedResult,
    errorMessage,
    body,
  });
  const tag = accepted
    ? "*** ACCEPTED — FINDING: non-admin received a RESULT ***"
    : refused
      ? "refused"
      : transient
        ? "TRANSIENT (wrapper error — NOT an authz decision)"
        : "other";
  console.log(`${String(status).padStart(4)}  ${id.slice(0, 12)}  ${name.padEnd(28)} ${tag}`);
  if (!refused && !accepted) {
    const oneLine = body.replace(/\s+/g, " ").slice(0, 160);
    console.log(`        ${oneLine}`);
  } else if (refused && errorMessage) {
    console.log(`        guard: ${errorMessage}`);
  }
}

/* ---- summary ---- */
const refusedN = results.filter((r) => r.refused).length;
const acceptedN = results.filter((r) => r.accepted).length;
const noopN = results.filter((r) => r.noop).length;
const schemaN = results.filter((r) => r.schemaError).length;
const transientN = results.filter((r) => r.transient).length;
const expiredN = results.filter((r) => r.expired).length;
const otherN = results.length - refusedN - acceptedN - noopN - schemaN - transientN - expiredN;

console.log("");
console.log("===== SUMMARY =====");
console.log(
  `probed=${results.length} refused=${refusedN} noop=${noopN} schema_error=${schemaN} transient=${transientN} expired=${expiredN} other=${otherN} ACCEPTED=${acceptedN}`,
);
console.log(`serverfn_round_trips=${results.filter((r) => r.kind === "serverfn").length}`);
if (acceptedN > 0) process.exitCode = 5;
if (expiredN > 0) process.exitCode = 6;

/* ---- negative control ---- */
console.log("");
console.log("===== NEGATIVE CONTROL: the probe must be able to observe a NON-refusal =====");
try {
  const res = await fetch(`${URL}/rest/v1/products?select=id&limit=1`, { headers: H });
  const ok = res.status >= 200 && res.status < 300;
  console.log(
    `GET /products -> ${res.status} ${ok ? "(readable — probe can observe non-refusal, so the refusals above are real authorization decisions)" : "(ALSO REFUSED — probe is broken or the key is invalid; the refusals above prove nothing)"}`,
  );
  if (!ok) process.exitCode = 3;
} catch (e) {
  console.log(`negative control errored: ${e.message}`);
  process.exitCode = 3;
}

/* ---- machine-readable evidence ---- */
const outPath = process.env.PROBE_OUT || "";
if (outPath) {
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        principal,
        jwtRole,
        deployed: DEPLOYED,
        probed: results.length,
        refused: refusedN,
        noop: noopN,
        schema_error: schemaN,
        transient: transientN,
        expired: expiredN,
        other: otherN,
        accepted: acceptedN,
        serverfn_round_trips: results.filter((r) => r.kind === "serverfn").length,
        rows: results,
      },
      null,
      2,
    ),
  );
  console.log(`\nwrote ${outPath}`);
}
