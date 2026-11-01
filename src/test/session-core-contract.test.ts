import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Phase D source contract. These assertions catch wire/SQL drift, but do not
 * replace the disposable PGlite role fixture or a live migration readback.
 * Existing join/QR PGlite suites execute their own canonical migrations.
 */
const root = process.cwd();
const source = (path: string) => readFileSync(resolve(root, path), "utf8");
const sessions = source("src/lib/sessions.functions.ts");
const manage = source("src/lib/session-manage.functions.ts");
const attendance = source("src/lib/attendance.functions.ts");
const joinGuard = source("supabase/migrations/20260926100000_session_join_lifecycle.sql");
const guardRejoin = source("supabase/migrations/20260915120000_join_session_guarded_rejoin.sql");
const qrRepair = source("supabase/migrations/20260923091000_attendance_challenge_p1_repair.sql");
const privacy = source("supabase/migrations/20260930103000_session_core_privacy_waitlist.sql");
const corePolicy = source(
  "supabase/migrations/20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql",
);
const chatPolicy = source(
  "supabase/migrations/20260918232631_c79c6632-92fc-4597-8aca-900467f44595.sql",
);
const share = source("src/lib/slug.functions.ts");
const mcpJoin = source("src/lib/mcp/tools/join-session-with-confirmation.ts");
const askRegistry = source("src/lib/ask-ilwir/registry.server.ts");

function between(body: string, from: string, to: string): string {
  const start = body.indexOf(from);
  const end = body.indexOf(to, start + from.length);
  expect(start, `missing start anchor ${from}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing end anchor ${to}`).toBeGreaterThan(start);
  return body.slice(start, end);
}

describe("Phase D session core — canonical wire and privilege contract", () => {
  it("creates the session and host enrollment in one RPC, never a separate participant insert", () => {
    const create = between(
      sessions,
      "export const createSession =",
      "export const getSessionJoinedCount =",
    );
    expect(create).toContain('"create_session_with_host_participant"');
    expect(create).toContain("if (!row?.id) throw new Error");
    expect(create).not.toMatch(/from\("session_participants"\)\.insert/);
  });

  it("admits through the locked canonical join RPC and fails closed on schema drift", () => {
    const join = between(sessions, "export const joinSession =", "// ── Position capture");
    expect(join).toContain('supabase.rpc("join_session"');
    expect(join).toContain('myExisting?.status === "kicked"');
    expect(join).toContain('st === "cancelled"');
    expect(join).toContain("if (recoverableRpcFailure)");
    expect(join).not.toMatch(/\.upsert\(|\.insert\(\{\s*session_id/);
    expect(guardRejoin).toContain("ilwir.join_authorized");
    expect(joinGuard).toContain("ILWIR_JOIN_LIFECYCLE_GUARD_V1");
    expect(joinGuard).toContain("s.status::text IN ('scheduled', 'live')");
    expect(joinGuard).toContain("s.end_at > clock_timestamp()");
    expect(joinGuard).toContain("Session is closed or has ended");
  });

  it("keeps MCP join preview read-only and confirms via the same locked RPC with waitlist support", () => {
    expect(mcpJoin).toContain("if (!confirm)");
    expect(mcpJoin).toMatch(/sb\.rpc\("join_session",\s*\{\s*_session_id:\s*session_id,?\s*\}\)/);
    expect(mcpJoin).toContain('status === "waitlist"');
    expect(mcpJoin).toContain('p.status === "joined" || p.status === "attended"');
    expect(mcpJoin).not.toMatch(/\.from\("session_participants"\)\s*\.insert\(/);
    expect(mcpJoin).not.toContain("spotsLeft <= 0) return errorResult");
  });

  it("routes Ask ILWIR join through the canonical RPC and does not fake a direct leave", () => {
    const askJoin = between(
      askRegistry,
      "export const joinSessionAction:",
      "export const leaveSessionAction:",
    );
    const askLeave = between(
      askRegistry,
      "export const leaveSessionAction:",
      "export const updateProfileContactAction:",
    );
    expect(askJoin).toMatch(
      /ctx\.supabase\.rpc\("join_session",\s*\{\s*_session_id:\s*input\.session_id,?\s*\}\)/,
    );
    expect(askJoin).toContain('status === "waitlist" ? "waitlisted" : "joined"');
    expect(askJoin).not.toMatch(/\.from\("session_participants"\)|\.upsert\(/);
    expect(askLeave).toContain('code: "continue_in_app"');
    expect(askLeave).not.toMatch(/\.from\("session_participants"\)|\.update\(\{ status:/);
  });

  it("keeps kick, leave, host edit, and cancellation semantics separate", () => {
    const leave = between(sessions, "export const leaveSession =", "export const checkInWithQr =");
    const edit = between(
      manage,
      "export const updateSessionFields =",
      "export const cancelSessionWithBroadcast =",
    );
    const cancel = between(
      manage,
      "export const cancelSessionWithBroadcast =",
      "export const updateSessionPaymentQr =",
    );
    expect(leave).toContain('row.status as string) === "kicked"');
    expect(leave).toContain('"release_session_participant_and_promote_waitlist"');
    expect(leave).toContain('p_action: "self_leave"');
    expect(leave).toContain("p_actor_id: userId");
    expect(leave).toContain("transition.promoted_user_id");
    expect(leave).not.toContain('"promote_next_waitlist_player"');
    expect(leave).not.toMatch(/\.update\(\{\s*status:\s*"left"/);
    expect(edit).toContain("await assertHost(supabase, userId, data.session_id)");
    expect(edit).toContain('current.status === "cancelled"');
    expect(edit).toContain("p0.capacity !== undefined");
    expect(cancel).toContain("await assertHost(supabase, userId, data.session_id)");
    expect(cancel).toMatch(/status: "cancelled",\s*chat_read_only: true/);
  });

  it("keeps participant-issued QR challenges separate from host scans and attendance stamps", () => {
    const scan = between(
      attendance,
      "async function runScan(",
      "export const getMyAttendancePass =",
    );
    expect(scan).toContain('reason: "needs_qr"');
    expect(scan).toContain('"consume_attendance_challenge"');
    expect(scan).toContain('_mode: "host_scan"');
    expect(scan).not.toMatch(/\.update\(\{\s*attended_at:/);
    expect(attendance).toContain('"mint_attendance_challenge"');
    expect(qrRepair).toMatch(/gen_random_bytes\(32\)/);
    expect(qrRepair).toContain("interval '60 seconds'");
    expect(qrRepair).toContain("FOR UPDATE");
    expect(qrRepair).toContain("qr_verified");
  });

  it("pins the effective host/participant/stranger/anon row policies and chat unlock gate", () => {
    expect(corePolicy).toContain('CREATE POLICY "sessions read public anon"');
    expect(corePolicy).toContain('CREATE POLICY "sessions read authenticated"');
    expect(corePolicy).toContain('CREATE POLICY "participants read relevant"');
    expect(corePolicy).toContain("FOR SELECT TO anon");
    expect(corePolicy).toContain("FOR SELECT TO authenticated");
    expect(corePolicy).toContain("public.can_view_session(id, auth.uid())");
    expect(corePolicy).toContain("user_id = auth.uid() OR public.is_session_host");
    expect(chatPolicy).toContain("SELECT public.is_session_unlocked(_session_id, _user_id)");
    expect(chatPolicy).toContain("public.is_session_chat_open(session_id, auth.uid())");
    expect(chatPolicy).toContain('CREATE POLICY "session_chat send participants"');
  });

  it("keeps anonymous slug previews public and excludes payment QR, phone and roster fields", () => {
    const preview = between(
      share,
      "export const previewSessionBySlug =",
      "export const resolveUserHandle =",
    );
    // The public-only filter moved into the shared lookup (direct slug AND
    // alias redirect). Pin that the preview goes through it and that BOTH
    // branches of the helper keep `visibility = public`.
    expect(preview).toContain("await findPublicSessionBySlug(");
    expect(preview).not.toContain('.from("sessions")');
    const helper = between(
      share,
      "async function findPublicSessionBySlug",
      "export const resolveSessionSlug =",
    );
    expect(helper.match(/\.eq\("visibility", "public"\)/g)?.length).toBe(2);
    expect(helper.match(/\.from\("sessions"\)/g)?.length).toBe(2);
    expect(preview).not.toContain('select("*")');
    expect(preview).not.toMatch(/payment_qr_url|qr_token|phone|session_participants/);
    const detail = between(sessions, "export const getSessionDetail =", "export const ");
    const projection = detail.match(/\.from\("sessions"\)\s*\.select\(\s*"([^"]+)"/);
    expect(projection).not.toBeNull();
    expect(projection?.[1]).not.toMatch(/payment_qr_url|qr_token|phone/);
    expect(detail).toContain("const canSeePaymentQr =");
    expect(detail).toContain("supabaseAdmin");
    expect(detail).toContain('.select("payment_qr_url")');
  });

  it("revokes both private columns without granting new fields and counts attended seats", () => {
    expect(privacy).toContain(
      "has_column_privilege('anon', 'public.sessions'::regclass, a.attname, 'SELECT')",
    );
    expect(privacy).toContain("a.attname NOT IN ('payment_qr_url', 'qr_token')");
    expect(privacy).toContain("a.attrelid = 'public.sessions'::regclass");
    expect(privacy).toContain("REVOKE SELECT ON public.sessions");
    expect(privacy).toContain(
      "REVOKE INSERT ON public.session_participants FROM PUBLIC, anon, authenticated",
    );
    expect(privacy).toContain("CREATE OR REPLACE FUNCTION public.promote_next_waitlist_player");
    expect(privacy).toContain("AND status IN ('joined', 'attended')");
    expect(privacy).toContain("FOR UPDATE SKIP LOCKED");
    expect(privacy).toContain("v_status NOT IN ('scheduled', 'live')");
    expect(privacy).toContain("v_end_at IS NULL OR v_end_at <= clock_timestamp()");
    expect(privacy).toContain("ORDER BY sp.joined_at ASC, sp.id ASC");
    expect(source("scripts/verify-session-core-contract.cjs")).toContain("new PGlite()");
  });
});
