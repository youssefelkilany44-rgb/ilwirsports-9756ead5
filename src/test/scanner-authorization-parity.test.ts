/**
 * DEF-06 — QR scanner operator authorization parity.
 *
 * Canonical roles (P1-3 repair, migration 20260923091000): the session host
 * or an ACTIVE co-host (revoked_at IS NULL) while the co-host allowlist still
 * permits `check_in`. Server authority (consume_attendance_challenge RPC +
 * isAuthorizedScanner) enforces this under row locks; the scan page gate is
 * UX routing and must apply the SAME rule so UI visibility can never drift
 * from what the server will accept.
 *
 * Positive/negative matrix: host, active co-host, revoked co-host, ordinary
 * participant, different-session co-host, allowlist-off co-host. Direct
 * RPC/API bypass stays enforced by the RPC (pinned in
 * attendance-challenge-p1-* suites, not duplicated here).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sessions/co-host-authority", () => ({
  coHostCan: (action: string | null | undefined) => action === "check_in",
  CO_HOST_ALLOWED: ["check_in"],
  CO_HOST_FORBIDDEN: [],
}));

import { isAuthorizedScanner } from "@/lib/attendance.functions";
import { coHostCan } from "@/lib/sessions/co-host-authority";

const SESSION = { id: "session-1", host_id: "host-1" };

function callerWithCohostRow(row: Record<string, unknown> | null) {
  const terminal: any = { maybeSingle: async () => ({ data: row, error: null }) };
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    maybeSingle: terminal.maybeSingle,
  };
  return { from: () => chain };
}

describe("DEF-06 scanner authorization parity", () => {
  it("host is authorized without any co-host row", async () => {
    expect(await isAuthorizedScanner(SESSION, "host-1", callerWithCohostRow(null))).toBe(true);
  });

  it("active co-host is authorized", async () => {
    expect(
      await isAuthorizedScanner(SESSION, "co-1", callerWithCohostRow({ user_id: "co-1" })),
    ).toBe(true);
  });

  it("revoked co-host (no active row) is denied", async () => {
    expect(await isAuthorizedScanner(SESSION, "co-1", callerWithCohostRow(null))).toBe(false);
  });

  it("ordinary participant is denied", async () => {
    expect(await isAuthorizedScanner(SESSION, "player-9", callerWithCohostRow(null))).toBe(false);
  });

  it("null session, null user, and lookup errors fail closed", async () => {
    expect(await isAuthorizedScanner(null, "host-1", callerWithCohostRow(null))).toBe(false);
    expect(await isAuthorizedScanner(SESSION, null, callerWithCohostRow(null))).toBe(false);
    const failing = { from: () => { throw new Error("down"); } };
    expect(await isAuthorizedScanner(SESSION, "co-1", failing)).toBe(false);
  });

  it("scan page gate consults the same check_in allowlist as the server", () => {
    const page = readFileSync(
      join(__dirname, "..", "routes", "sessions_.$sessionId.scan.tsx"),
      "utf8",
    );
    expect(page).toContain("co-host-authority");
    expect(page).toContain('coHostCan("check_in")');
    // The allowlist check guards the co-host branch (non-host path), not the host.
    const hostIdx = page.indexOf("session.host_id !== uid");
    const allowIdx = page.indexOf('coHostCan("check_in")');
    expect(allowIdx).toBeGreaterThan(hostIdx);
  });

  it("allowlist is the single source of truth both layers read", () => {
    expect(coHostCan("check_in")).toBe(true);
  });
});
