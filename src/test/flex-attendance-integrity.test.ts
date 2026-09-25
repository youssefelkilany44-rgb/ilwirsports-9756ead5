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

  it("rotateFlexMatchQR reaches the token only via the reviewed RPC", () => {
    expect(fns).toMatch(/get_flex_match_qr_token/);
    expect(fns).toMatch(/qr_token_still_valid/);
    // No raw qr_token SELECT: the grant-boundary test forbids it.
    // (qr_token_expires_at is explicitly allowed — public grant, non-secret.)
    const rotateIdx = fns.indexOf("rotateFlexMatchQR");
    const rotateBlock = fns.slice(rotateIdx, rotateIdx + 4000);
    expect(rotateBlock).not.toMatch(/\.select\([^)]*qr_token(?!_expires_at)[^)]*\)/);
  });

  it("scanFlexMatchQR admits doubles partners onto their own side", () => {
    expect(fns).toMatch(/partner_a:flex_players!flex_matches_partner_a_id_fkey/);
    expect(fns).toMatch(/userId === paUser/);
    expect(fns).toMatch(/userId === pbUser/);
  });

  it("rotateFlexMatchQR exists as the expired-token recovery path", () => {
    expect(fns).toMatch(/rotateFlexMatchQR/);
    expect(fns).toMatch(/qr_token_still_valid/);
    expect(fns).toMatch(/match_not_accepted/);
  });

  it("expired-token copy no longer tells users to re-accept", () => {
    expect(route).not.toMatch(/re-accept the match to issue a new one/);
    expect(route).toMatch(/Re-issue QR/);
  });

  it("admin dispute queue reads the note from flex_match_results, not flex_matches", () => {
    expect(hub).not.toMatch(/from\("flex_matches"\)[\s\S]{0,200}dispute_note, scheduled_at/);
    expect(hub).toMatch(/result:flex_match_results\(dispute_note, sets, reported_at, status\)/);
  });
});
