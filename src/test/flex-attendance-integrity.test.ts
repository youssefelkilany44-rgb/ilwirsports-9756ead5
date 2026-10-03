import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fns = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");
const route = readFileSync("src/routes/flexmatch.$leagueId.$matchId.tsx", "utf8");
const hub = readFileSync("src/lib/admin-competitions-hub.functions.ts", "utf8");

describe("flex attendance integrity (release 20260925)", () => {
  it("reportFlexResult holds the server-side scan gate (no scan — no score)", () => {
    expect(fns).toMatch(/scan_required/);
    expect(fns).toMatch(/side_a_scanned_at, side_b_scanned_at/);
  });

  it("recordMatchAttendance constrains organizer marks to real participants", () => {
    expect(fns).toMatch(/roster\.includes\(data\.user_id\)/);
  });

  it("recordMatchAttendance is idempotent and surfaces write errors", () => {
    expect(fns).toMatch(/ignoreDuplicates: true/);
    expect(fns).toMatch(/attendanceWriteError/);
  });

  it("recordMatchAttendance never flips to attended by row count alone", () => {
    expect(fns).not.toMatch(/requiredCount/);
    expect(fns).toMatch(/Only the QR scan ceremony/);
  });

  it("platform-admin gates use isPlatformAdmin (admin|super_admin), never exact-admin", () => {
    for (const fn of [
      "organizerResolveDispute",
      "autoConfirmStaleFlexResults",
      "closeFlexSeason",
      "getFlexMatchDisputeTimeline",
    ]) {
      const idx = fns.indexOf(`export const ${fn}`);
      expect(idx, fn).toBeGreaterThan(-1);
      const nextExport = fns.indexOf("\nexport const ", idx + 10);
      const body = nextExport > 0 ? fns.slice(idx, nextExport) : fns.slice(idx);
      expect(body, fn).toMatch(/isPlatformAdmin/);
      expect(body, fn).not.toMatch(/_role: "admin"/);
    }
  });
  it("rotate fails closed when the token lookup RPC errors", () => {
    const idx = fns.indexOf("export const rotateFlexMatchQR");
    const block = fns.slice(idx, idx + 4000);
    expect(block).toMatch(/tokenRpcError/);
    expect(block).toMatch(/qr_token_lookup_failed/);
  });
  it("rotateFlexMatchQR reaches the token only via the reviewed RPC", () => {
    expect(fns).toMatch(/get_flex_match_qr_token/);
    expect(fns).toMatch(/qr_token_still_valid/);
    // No raw qr_token SELECT: the grant-boundary test forbids it.
    // (qr_token_expires_at is explicitly allowed — public grant, non-secret.)
    const rotateIdx = fns.indexOf("rotateFlexMatchQR");
    const rotateBlock = fns.slice(rotateIdx, rotateIdx + 4000);
    expect(rotateBlock).not.toMatch(/\.select\([^)]*qr_token(?!_expires_at)[^)]*\)/);
  });

  it("scanFlexMatchQR never writes scan columns directly (RPC-only ceremony)", () => {
    const scanIdx = fns.indexOf("export const scanFlexMatchQR");
    const scanBlock = fns.slice(scanIdx, scanIdx + 9000);
    expect(scanBlock).toMatch(/\.rpc\("record_flex_scan"/);
    expect(scanBlock).not.toMatch(/side_a_scanned_at: now/);
    expect(scanBlock).not.toMatch(/side_b_scanned_at: now/);
    // Partner-side resolution now lives in the RPC (fixture-proven); the app
    // only consumes the decided side.
    expect(scanBlock).toMatch(/const mySide = \(s\.side === "b" \? "b" : "a"\)/);
  });

  it("rotateFlexMatchQR exists as the expired-token recovery path", () => {
    expect(fns).toMatch(/rotateFlexMatchQR/);
    expect(fns).toMatch(/qr_token_still_valid/);
    expect(fns).toMatch(/match_not_accepted/);
  });

  it("only side B shows the credential, and there is no self-verify path (STD-02)", () => {
    // T070 v2: the credential is a rotating code, not a token QR — but the
    // side-B-only display rule is unchanged.
    expect(route).toContain('match.status === "accepted" && mySide === "b"');
    expect(route).toContain("RotatingCodeGate");
    expect(route).not.toContain("Verify my side on this device");
    expect(route).not.toMatch(/<a href=\{url\}/);
  });

  it("rotation copy never tells users to re-accept (codes rotate automatically)", () => {
    expect(route).not.toMatch(/re-accept/);
    expect(route).toContain("new code in");
  });

  it("admin dispute queue reads the note from flex_match_results, not flex_matches", () => {
    expect(hub).not.toMatch(/from\("flex_matches"\)[\s\S]{0,200}dispute_note, scheduled_at/);
    expect(hub).toMatch(/result:flex_match_results\(dispute_note, sets, reported_at, status\)/);
  });
});
