import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Host participant action sheet guards (attended / no-show / manual refund).
 *
 * Invariants:
 *  1. Every action fn is host-gated server-side via assertHost — UI gating is
 *     never the authorization boundary.
 *  2. Attended override bypasses is_session_unlocked BY DESIGN (QR/camera
 *     failure path) but is stamped source='host_override' for audit review.
 *  3. No-show NEVER flips session_participants.status — the canonical
 *     reliability axis (reputation-compute DIS: joined-minus-attended) must
 *     stay the only discipline signal; no_show lives in attendance_audit_log.
 *  4. Manual refund writes an append-only payment_refund_events ledger row,
 *     routes status to refund_requested for the ADMIN settlement funnel, and
 *     never self-settles money.
 *  5. Refund triggers the ATOMIC promote_next_waitlist_player RPC
 *     (migration 20260823190500) with graceful preview-env degradation.
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const HOST_OPS = "src/lib/host-ops.functions.ts";
const HOST_ROUTE = "src/routes/sessions_.$sessionId.host.tsx";

function fnBody(src: string, exportName: string): string {
  const start = src.indexOf(`export const ${exportName}`);
  if (start === -1) throw new Error(`${exportName} not found`);
  const next = src.indexOf("\nexport const ", start + 1);
  return src.slice(start, next === -1 ? src.length : next);
}

describe("HOST-1 · authorization gates", () => {
  it("all three action fns call assertHost before any read/write", () => {
    const src = read(HOST_OPS);
    for (const fn of [
      "markParticipantAttended",
      "markParticipantNoShow",
      "issueManualRefund",
    ]) {
      const body = fnBody(src, fn);
      const gateIdx = body.indexOf("await assertHost(supabase, userId");
      expect(gateIdx, `${fn} missing assertHost`).toBeGreaterThan(-1);
      // Gate must precede every table write.
      for (const table of ['from("attendance_audit_log")', 'from("payment_refund_events")']) {
        const writeIdx = body.indexOf(table);
        if (writeIdx > -1) expect(gateIdx, `${fn}: gate after ${table}`).toBeLessThan(writeIdx);
      }
    }
  });

  it("inputs are zod-validated with uuid sessionId + userId; refund reason min 3 chars", () => {
    const src = read(HOST_OPS);
    for (const fn of ["markParticipantAttended", "markParticipantNoShow"]) {
      const body = fnBody(src, fn);
      expect(body).toMatch(/sessionId: z\.string\(\)\.uuid\(\)/);
      expect(body).toMatch(/userId: z\.string\(\)\.uuid\(\)/);
    }
    const refund = fnBody(src, "issueManualRefund");
    expect(refund).toMatch(/reason: z\.string\(\)\.trim\(\)\.min\(3\)\.max\(500\)/);
  });

  it("no-show refuses the host themselves and attended rows", () => {
    const body = fnBody(read(HOST_OPS), "markParticipantNoShow");
    expect(body).toContain('throw new Error("Cannot no-show the host")');
    expect(body).toMatch(/Already marked attended — cannot flip to no-show/);
  });
});

describe("HOST-2 · attended override semantics", () => {
  const body = fnBody(read(HOST_OPS), "markParticipantAttended");

  it("does NOT require is_session_unlocked — that bypass is the feature", () => {
    expect(body).not.toContain("is_session_unlocked");
  });

  it("stamps source='host_override' so audits distinguish overrides from scans", () => {
    expect(body).toContain('source: "host_override"');
    expect(body).toContain('action: "manual_check_in"');
  });

  it("is idempotent: already-attended short-circuits without a second audit row", () => {
    expect(body).toContain("alreadyAttended: true");
    const guardIdx = body.indexOf("alreadyAttended");
    const updateIdx = body.indexOf('.update({ status: "attended" })');
    expect(guardIdx).toBeLessThan(updateIdx);
  });

  it("keyed by userId (not participant_id) so the drawer needs no internal ids", () => {
    expect(body).toMatch(/\.eq\("user_id", data\.userId\)/);
  });
});

describe("HOST-3 · no-show discipline WITHOUT parallel truth", () => {
  const body = fnBody(read(HOST_OPS), "markParticipantNoShow");

  it("never mutates session_participants.status (DIS axis stays canonical)", () => {
    expect(body).not.toContain(".update({");
    // The only write is the audit-log marker.
    expect(body).toContain('from("attendance_audit_log").insert');
    expect(body).toContain('action: "no_show"');
  });

  it("audit row keeps previous_status === new_status so joined-minus-attended math is untouched", () => {
    expect(body).toContain("previous_status: p.status");
    expect(body).toContain("new_status: p.status");
  });
});

describe("HOST-4 · manual refund ledger discipline", () => {
  const body = fnBody(read(HOST_OPS), "issueManualRefund");

  it("requires an APPROVED participant_payments row for the target user", () => {
    expect(body).toMatch(/Only approved payments can be refunded/);
    expect(body.indexOf("approved")).toBeGreaterThan(-1);
  });

  it("writes append-only payment_refund_events row with reason + amount", () => {
    expect(body).toContain("await recordRefundLedgerRow(supabase, {");
    expect(body).toContain("{ requireLedger: true }");
    expect(body).toContain('action: "manual_host_refund"');
    expect(body).toContain("note: data.reason");
    expect(body).toContain("amount_cents: pay.amount_cents ?? null");
  });

  it("routes to refund_requested for the ADMIN funnel — never self-settles", () => {
    expect(body).toMatch(/status: "refund_requested", refund_reason: data\.reason/);
    expect(body.toLowerCase()).not.toMatch(/hitpay|refund_api|transfer_refund/);
  });

  it("captures and throws error on participant_payments status update (FR-E72)", () => {
    expect(body).toMatch(/const \{ error: upErr \} = await supabase\s+\.from\("participant_payments"\)\s+\.update/);
    expect(body).toContain("if (upErr) throw new Error(upErr.message);");
  });

  it("idempotent: duplicate ledger entries per (payment_id, action) are skipped", () => {
    expect(body).toMatch(/\.eq\("action", "manual_host_refund"\)/);
    expect(body).toContain("alreadyIssued: true");
    const dedupeIdx = body.indexOf('(count ?? 0) > 0');
    const insertIdx = body.indexOf("await recordRefundLedgerRow(supabase, {");
    expect(dedupeIdx).toBeGreaterThan(-1);
    expect(dedupeIdx).toBeLessThan(insertIdx);
  });

  it("fires atomic promote_next_waitlist_player with graceful migration-absent fallback", () => {
    expect(body).toContain('"promote_next_waitlist_player"');
    expect(body).toMatch(/PGRST202/, );
    expect(body).toContain("[issueManualRefund] waitlist promotion failed:");
  });

  it("promoted player is notified via the central enqueue pipeline, best-effort", () => {
    expect(body).toContain("waitlist_promoted");
    expect(body).toContain("dedupKey: `waitlist-promote:${data.sessionId}:${promotedUserId}`");
  });

  it("appends a dashboard-visible audit entry (manual_refund_issued) without failing the flow", () => {
    expect(body).toContain('action: "manual_refund_issued"');
    const auditBlock = body.slice(body.indexOf("manual_refund_issued") - 400);
    expect(auditBlock).toMatch(/console\.warn\("\[issueManualRefund\] audit append failed/);
  });
});

const PARTICIPANT_SHEET = "src/components/sessions/ParticipantActionSheet.tsx";

describe("HOST-5 · drawer wiring in host console", () => {
  const ui = read(HOST_ROUTE);
  const sheet = read(PARTICIPANT_SHEET);

  it("host console mounts ParticipantActionSheet", () => {
    expect(ui).toContain("<ParticipantActionSheet");
  });

  it("drawer binds all three userId-keyed fns and passes data-testids for QA", () => {
    expect(sheet).toContain("markParticipantAttended");
    expect(sheet).toContain("markParticipantNoShow");
    expect(sheet).toContain("issueManualRefund");
    expect(sheet).toMatch(/refund-reason-/);
    expect(sheet).toMatch(/refund-cta-/);
  });

  it("refund CTA renders only on paid sessions with an APPROVED payment chip state", () => {
    expect(sheet).toMatch(/!isFreeSession && pay\.status === "approved"/);
  });

  it("refund reason is enforced client-side too (min 3 chars) before hitting the server", () => {
    expect(sheet).toMatch(/refundReason\.trim\(\)\.length < 3/);
  });

  it("D-04: host override is never a one-tap substitute for QR verification", () => {
    // A manual override must be explicit, reasoned and disclosed.
    expect(sheet).toMatch(/attendReason\.trim\(\)\.length < 3/);
    expect(sheet).toMatch(/attend-reason-/);
    expect(sheet).toMatch(/attend-confirm-/);
    expect(sheet).toMatch(/attend-cta-/);
    expect(sheet).toContain("Confirm override");
    // The host must be told QR verification was bypassed.
    expect(sheet).toMatch(/QR check-in was bypassed/);
    // The CTA must not read as a verified check-in.
    expect(sheet).toContain("Record attended (host override)");
  });

  it("D-04: an unverified manual override never renders a success toast", () => {
    // toast.success is reserved for verified/authoritative outcomes; an override
    // that bypassed QR must not borrow that visual language.
    const attendBlock = sheet.slice(
      sheet.indexOf("async function handleAttend"),
      sheet.indexOf("async function handleNoShow"),
    );
    expect(attendBlock.length).toBeGreaterThan(0);
    expect(attendBlock).not.toMatch(/toast\.success/);
    expect(attendBlock).toMatch(/toast\.info/);
  });

  it("D-04: audit drawer distinguishes a host override from verified attendance", () => {
    // Verified QR and manual override both land on status='attended', so the
    // audit `source` chip is the only place the distinction is visible.
    expect(ui).toMatch(/data-testid="audit-source"/);
    expect(ui).toContain("QR bypassed");
    expect(ui).toMatch(/case "self_qr"/);
    // manual_check_in must no longer be presented as an ordinary check-in.
    expect(ui).not.toContain('return "Manual check-in"');
    expect(ui).toContain('return "Host override"');
  });

  it("existing bulk reconcile card remains untouched (separate concern)", () => {
    expect(ui).toContain("reconcileAttendance");
    expect((ui.match(/useServerFn\(reconcileAttendance\)/g) ?? []).length).toBe(1);
  });
});
