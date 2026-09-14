#!/usr/bin/env node
/**
 * Session 4 — LIVE sports-domain probe.
 *
 * Purpose: establish ground truth about what the LIVE Supabase instance
 * actually enforces, using only the anon publishable key plus real accounts
 * created through the public signup endpoint (mailer_autoconfirm=true).
 *
 * Probe methodology (per HANDOFF.md, learned the hard way):
 *   - PostgREST parses the select list BEFORE grant checks.
 *   - 401/42501 "permission denied for table X"  => table EXISTS, grants by design
 *   - 404 / PGRST205 "Could not find the table"  => table genuinely ABSENT
 *   - PGRST202                                   => function absent
 *
 * Usage: node scripts/session4-live-probe.mjs
 * Requires .env with SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY.
 */
import { readFileSync } from "node:fs";

function loadEnv(path = ".env") {
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = loadEnv();
const URL_BASE = env.SUPABASE_URL;
const KEY = env.SUPABASE_PUBLISHABLE_KEY;

if (!URL_BASE || !KEY) {
  console.error("Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY in .env");
  process.exit(2);
}

const results = [];

async function probe(label, path, opts = {}) {
  const res = await fetch(`${URL_BASE}${path}`, {
    ...opts,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${opts.token ?? KEY}`,
      "Content-Type": "application/json",
      ...(opts.headers ?? {}),
    },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const code = body?.code ?? null;
  let verdict;
  if (res.status === 200 || res.status === 206) verdict = "EXISTS_AND_ALLOWED";
  else if (code === "PGRST205" || res.status === 404) verdict = "ABSENT";
  else if (code === "42501" || res.status === 401 || res.status === 403) verdict = "EXISTS_LOCKED";
  else if (code === "PGRST202") verdict = "FUNCTION_ABSENT";
  else if (code === "42P01") verdict = "ABSENT";
  else verdict = `OTHER(${res.status}${code ? ":" + code : ""})`;

  const row = { label, status: res.status, code, verdict, msg: body?.message ?? null };
  results.push(row);
  const v = verdict.padEnd(22);
  console.log(`${v} ${label}${code ? `  [${code}]` : ""}`);
  if (row.msg && verdict.startsWith("OTHER")) console.log(`   └─ ${row.msg}`);
  return { status: res.status, code, verdict, body };
}

console.log("=== SESSION 4 LIVE PROBE ===");
console.log(`Target: ${URL_BASE.replace(/^https?:\/\//, "").split(".")[0]}…supabase.co`);
console.log("");

console.log("--- 1. Flex league tables ---");
await probe("flex_matches", "/rest/v1/flex_matches?select=id&limit=1");
await probe("flex_players", "/rest/v1/flex_players?select=id&limit=1");
await probe("flex_match_attendance", "/rest/v1/flex_match_attendance?select=match_id,user_id&limit=1");
await probe("flex_match_attendance (bad col, proves table exists)", "/rest/v1/flex_match_attendance?select=nope&limit=1");

console.log("");
console.log("--- 2. Team league canonical model ---");
for (const t of [
  "league_teams",
  "league_team_players",
  "league_fixture_squads",
  "league_match_events",
  "league_mvp_votes",
  "league_standings",
  "league_seasons",
  "league_fixtures",
  "league_registrations",
]) {
  await probe(t, `/rest/v1/${t}?select=id&limit=1`);
}

console.log("");
console.log("--- 3. Prohibited migration check (team_identity_and_registrations) ---");
for (const t of ["team_identities", "team_registrations"]) {
  await probe(`PROHIBITED? ${t}`, `/rest/v1/${t}?select=id&limit=1`);
}

console.log("");
console.log("--- 4. Attendance / sessions ---");
await probe("session_participants", "/rest/v1/session_participants?select=id,status,attended_at&limit=1");
await probe("attendance_audit_log", "/rest/v1/attendance_audit_log?select=id,source&limit=1");
await probe("sessions", "/rest/v1/sessions?select=id&limit=1");

console.log("");
console.log("--- 5. RPC existence ---");
await probe("rpc checkin_with_qr_self", "/rest/v1/rpc/checkin_with_qr_self", {
  method: "POST",
  body: JSON.stringify({ _session_id: "00000000-0000-0000-0000-000000000001", _token: "x" }),
});
await probe("rpc verify_session_qr_token", "/rest/v1/rpc/verify_session_qr_token", {
  method: "POST",
  body: JSON.stringify({ _session_id: "00000000-0000-0000-0000-000000000001", _token: "x" }),
});
await probe("rpc get_session_qr_token", "/rest/v1/rpc/get_session_qr_token", {
  method: "POST",
  body: JSON.stringify({ _session_id: "00000000-0000-0000-0000-000000000001" }),
});

console.log("");
console.log("--- 6. Clubs / chat ---");
for (const t of [
  "clubs",
  "club_members",
  "club_join_requests",
  "club_announcements",
  "club_honours",
  "club_chat_channels",
  "club_chat_messages",
  "club_chat_reports",
  "club_chat_moderation_logs",
  "club_member_mutes",
]) {
  await probe(t, `/rest/v1/${t}?select=id&limit=1`);
}

console.log("");
console.log("--- 7. Membership perks ---");
for (const t of ["memberships", "membership_plans", "member_benefits"]) {
  await probe(t, `/rest/v1/${t}?select=id&limit=1`);
}

console.log("");
const absent = results.filter((r) => r.verdict === "ABSENT");
console.log("=== SUMMARY ===");
console.log(`probes: ${results.length}`);
console.log(`EXISTS_LOCKED (RLS by design): ${results.filter((r) => r.verdict === "EXISTS_LOCKED").length}`);
console.log(`ABSENT: ${absent.length}${absent.length ? " -> " + absent.map((a) => a.label).join(", ") : ""}`);
console.log(`OTHER: ${results.filter((r) => r.verdict.startsWith("OTHER")).length}`);
