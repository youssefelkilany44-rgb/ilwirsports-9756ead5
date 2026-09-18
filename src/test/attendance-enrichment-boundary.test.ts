import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Attendance enrichment boundary invariants (§11).
 *
 * Post-check-in enrichment (venue_type/weather_tone) was written through
 * the user-role client while the participant guard rejected those columns —
 * and the empty catch swallowed the failure, so achievement queries
 * silently missed rows. The guard now permits exactly those two columns
 * write-once for the row owner, and the app logs failures loudly.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIG =
  "supabase/migrations/20260918140000_participant_enrichment_write_once.sql";

describe("enrichment write-once boundary", () => {
  it("guard allowlists exactly the two enrichment columns", () => {
    const sql = read(MIG);
    expect(sql).toContain("venue_type_at_attended");
    expect(sql).toContain("weather_tone_at_attended");
  });

  it("overwrites and null-outs stay rejected (first write wins)", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/participant_enrichment_frozen/);
    expect(sql).toMatch(/OLD\.venue_type_at_attended IS NOT NULL/);
    expect(sql).toMatch(/OLD\.weather_tone_at_attended IS NOT NULL/);
  });

  it("authority columns stay host/RPC-only (no general weakening)", () => {
    const sql = read(MIG);
    const body = sql.replace(/--[^\n]*/g, "");
    expect(body).not.toMatch(/attended_at/);
    expect(body).not.toMatch(/payment/i);
  });

  it("app code logs enrichment failure instead of swallowing", () => {
    const src = read("src/lib/sessions.functions.ts");
    expect(src).not.toMatch(/swallow — non-blocking/);
    expect(src).toMatch(/enrichment write failed/);
  });
});
