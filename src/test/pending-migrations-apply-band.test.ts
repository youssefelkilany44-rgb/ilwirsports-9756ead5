/**
 * The apply band must only contain SQL that is meant to run.
 *
 * WHY THIS EXISTS
 *
 * `supabase db push` applies every file in `supabase/migrations/` whose
 * timestamp prefix is not already in the migration history. A filename suffix
 * like `_NOT_APPLIED` is a HUMAN signal — the CLI does not read it. So an
 * owner-pending or explicitly-forbidden migration sitting in that directory is
 * one command away from executing in production.
 *
 * `docs/ai/CANONICAL_PENDING_MIGRATIONS.md` records this as a HAZARD. The four
 * affected files were moved to `supabase/drafts/pending-owner-review/` on
 * 2026-09-14. This test keeps them from drifting back.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const APPLY_BAND = path.resolve("supabase/migrations");
const PENDING_DIR = path.resolve("supabase/drafts/pending-owner-review");

/** The one migration the owner explicitly forbade applying. */
const FORBIDDEN = "20260904030600_team_identity_and_registrations.sql";

describe("supabase/migrations is a clean apply band", () => {
  const files = fs.readdirSync(APPLY_BAND);

  it("contains no file marked _NOT_APPLIED", () => {
    const offenders = files.filter((f) => /_NOT_APPLIED/i.test(f));
    expect(
      offenders,
      `These are owner-pending but would be executed by \`supabase db push\`. ` +
        `Move them to supabase/drafts/pending-owner-review/: ${offenders.join(", ")}`,
    ).toEqual([]);
  });

  it("does not contain the owner-forbidden team-identity migration", () => {
    expect(files).not.toContain(FORBIDDEN);
  });

  it("still holds the migrations that ARE meant to run", () => {
    // Guards against a future "cleanup" that empties the directory.
    expect(files.filter((f) => f.endsWith(".sql")).length).toBeGreaterThan(100);
  });
});

describe("the relocated pending files are preserved, not deleted", () => {
  const expected = [
    "20260904030600_team_identity_and_registrations.DRAFT.sql",
    "20260909120000_join_session_no_kicked_reactivation.DRAFT.sql",
    "20260909_laneC_signed_action_consumptions.DRAFT.sql",
    "20260914090000_attendance_verified_xp.DRAFT.sql",
  ];

  it("keeps every pending file on disk", () => {
    for (const f of expected) {
      expect(fs.existsSync(path.join(PENDING_DIR, f)), `${f} must still exist`).toBe(true);
    }
  });

  it("keeps the forbidden migration's content intact", () => {
    const sql = fs.readFileSync(path.join(PENDING_DIR, expected[0]), "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.teams");
    expect(sql).toContain("team_season_registrations");
  });
});
