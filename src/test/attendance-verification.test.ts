/**
 * ATTENDANCE INTEGRITY — verified (QR-backed) vs host-attested attendance.
 *
 * Project law (AGENTS.md): "Attendance and session validation use real
 * QR-backed records; a host alone never validates a session."
 *
 * These tests pin the reader-side predicate AND the writer-side invariants
 * that keep the two kinds of attendance from collapsing into one:
 *
 *  1. attendanceProvenance() classifies strictly from status + attended_at.
 *  2. The QR-backed writers stamp attended_at (canonical evidence).
 *  3. The host override / reconcile writers NEVER stamp attended_at, so a
 *     single host tap cannot fabricate verified attendance.
 *  4. The (unapplied) XP migration gates `session_attended` XP on that stamp,
 *     so a host-attested row cannot earn the verified-attendance reward.
 *  5. The host roster chip renders the two kinds differently.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  attendanceProvenance,
  isVerifiedAttendance,
} from "@/lib/sessions/attendance-verification";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function fnBody(src: string, exportName: string): string {
  const start = src.indexOf(`export const ${exportName}`);
  if (start === -1) throw new Error(`${exportName} not found`);
  const next = src.indexOf("\nexport const ", start + 1);
  return src.slice(start, next === -1 ? src.length : next);
}

const HOST_OPS = "src/lib/host-ops.functions.ts";
const ATTENDANCE_FNS = "src/lib/attendance.functions.ts";
const HOST_ROUTE = "src/routes/sessions_.$sessionId.host.tsx";
// Relocated 2026-09-14 out of supabase/migrations/ — the `_NOT_APPLIED` suffix
// does NOT stop `supabase db push`, so owner-pending SQL must not sit in the
// auto-apply band. Content is unchanged; only the path moved.
const XP_MIGRATION =
  "supabase/drafts/pending-owner-review/20260914090000_attendance_verified_xp.DRAFT.sql";

describe("ATT-1 · attendanceProvenance is the single source of truth", () => {
  it("only status='attended' WITH attended_at is verified", () => {
    expect(isVerifiedAttendance({ status: "attended", attended_at: "2026-09-14T10:00:00Z" })).toBe(
      true,
    );
    expect(attendanceProvenance({ status: "attended", attended_at: "2026-09-14T10:00:00Z" })).toBe(
      "verified",
    );
  });

  it("a host-attested row (status='attended', attended_at NULL) is NEVER verified", () => {
    expect(isVerifiedAttendance({ status: "attended", attended_at: null })).toBe(false);
    expect(attendanceProvenance({ status: "attended", attended_at: null })).toBe("host_attested");
    expect(attendanceProvenance({ status: "attended" })).toBe("host_attested");
  });

  it("non-attended statuses never read as attended", () => {
    for (const status of ["joined", "waitlist", "left", "kicked", "cancelled"]) {
      expect(attendanceProvenance({ status, attended_at: null })).toBe("not_attended");
      expect(isVerifiedAttendance({ status, attended_at: null })).toBe(false);
    }
    expect(attendanceProvenance(null)).toBe("not_attended");
    expect(attendanceProvenance(undefined)).toBe("not_attended");
    // Defensive: a stray stamp on a non-attended row must not read as verified.
    expect(isVerifiedAttendance({ status: "joined", attended_at: "2026-09-14T10:00:00Z" })).toBe(
      false,
    );
  });
});

describe("ATT-2 · QR-backed writers stamp the canonical evidence", () => {
  it("camera-scan runScan stamps via the authorized RPC, not a raw table UPDATE", () => {
    const src = read(ATTENDANCE_FNS);
    const body = fnBody(src, "scanAttendance");
    const scanWrite = src.slice(src.indexOf("async function runScan"));

    // Challenge authority (migration 20260918): attended_at is writable only
    // behind the stamper flag, and the scan path must go through
    // consume_attendance_challenge, which verifies the participant-presented
    // one-time credential (not a host-supplied token) inside a SECURITY
    // DEFINER body. The legacy token-only stamp RPC is retired from this path.
    expect(scanWrite).toContain("consume_attendance_challenge");
    expect(scanWrite).not.toContain("stamp_verified_attendance_by_host");
    expect(scanWrite).not.toContain("attended_at: new Date().toISOString()");
    expect(
      /from\("session_participants"\)[\s\S]{0,200}?\.update\(\{[^}]*attended_at/s.test(scanWrite),
      "runScan still sets attended_at through a direct table update",
    ).toBe(false);

    // sanity: the public endpoint still routes through the engine
    expect(body).toContain("runScan(");
  });

  it("self check-in RPC sets attended_at (source='self_qr')", () => {
    const sql = read("supabase/migrations/20260703153838_683521f9-2352-4f6b-b60a-dad063bd546f.sql");
    expect(sql).toContain("attended_at = v_now");
    expect(sql).toContain("'self_qr'");
  });
});

describe("ATT-3 · host-attested writers must NOT fabricate verified attendance", () => {
  it("markParticipantAttended (host override) never writes attended_at", () => {
    const body = fnBody(read(HOST_OPS), "markParticipantAttended");
    expect(body).not.toContain("attended_at");
    // It still records the auditable override marker.
    expect(body).toContain('source: "host_override"');
    expect(body).toContain("actor_id: userId");
  });

  it("reconcileAttendance (host bulk) never writes attended_at", () => {
    const body = fnBody(read(HOST_OPS), "reconcileAttendance");
    expect(body).not.toContain("attended_at");
    expect(body).toContain('source: "host_reconcile"');
  });

  it("the two host paths are distinguishable in the audit trail", () => {
    const src = read(HOST_OPS);
    expect(src).toContain('source: "host_override"');
    expect(src).toContain('source: "host_reconcile"');
  });
});

describe("ATT-4 · XP/reward derivation requires verified attendance", () => {
  it("the migration exists, is explicitly NOT APPLIED, and gates on attended_at", () => {
    const sql = read(XP_MIGRATION);
    expect(sql).toContain("NOT APPLIED");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.xp_on_participant_change()");
    expect(sql).toContain("NEW.attended_at IS NOT NULL");
    expect(sql).toContain("'session_attended'");
    // No XP amount change — existing truth stays authoritative.
    expect(sql).toContain("40, 'session_attended'");
    // Provenance is recorded on the event for downstream reward logic.
    expect(sql).toContain("'provenance', 'qr_backed'");
  });

  it("the applied (pre-fix) trigger is the one that awards on status alone", () => {
    // Guards the premise: if this changes, the migration above must be revisited.
    const applied = read(
      "supabase/migrations/20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql",
    );
    expect(applied).toContain("IF NEW.status = 'attended' AND OLD.status <> 'attended' THEN");
    expect(applied).not.toContain("attended_at IS NOT NULL");
  });
});

describe("ATT-5 · host roster chip distinguishes the two kinds", () => {
  const ui = read(HOST_ROUTE);

  it("uses the canonical predicate, not a raw status check, for the chip", () => {
    expect(ui).toContain("attendanceProvenance(p)");
    expect(ui).toContain('label: "Checked-in"');
    expect(ui).toContain('label: "Host-marked"');
  });

  it("the dashboard query loads attended_at so the chip can decide", () => {
    const src = read(HOST_OPS);
    expect(src).toContain('"id, user_id, status, joined_at, attended_at"');
  });
});
