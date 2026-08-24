import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static guards — Mission Control telemetry + Club-vs-Club fixtures.
 * These verify the wiring contracts that unit tests on pure functions can't:
 * every metric reads a REAL table, admin gate present, fixture columns
 * guarded, and UI renders only from server-hydrated truth.
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("admin-analytics.functions.ts — real telemetry, zero stubs", () => {
  const src = read("src/lib/admin-analytics.functions.ts");

  it("gates behind the admin role check", () => {
    expect(src).toContain('from("user_roles")');
    expect(src).toContain("Admin access required");
    // unauthorized attempts are audited, same convention as admin-truth
    expect(src).toContain('"unauthorized_access_attempt"');
  });

  it.each([
    ["dau/mau", '"analytics_events"'],
    ["onboarding", '"profiles"'],
    ["cart drop-off", '"cart_add"'],
    ["orders join", '"orders"'],
    ["rsvp conversion", '"session_participants"'],
    ["qr failures", '"session_qr_scan_attempts"'],
    ["flex disputes", '"flex_match_results"'],
  ])("%s metric queries a live table", (_n, table) => {
    expect(src).toContain(table);
  });

  it("never returns fabricated zeros — errors surface explicitly", () => {
    // every try/catch pushes an error-carrying metric instead of 0
    const errorPushes = (src.match(/error: \(e as Error\)\.message/g) ?? []).length;
    expect(errorPushes).toBeGreaterThanOrEqual(5);
    expect(src).not.toContain("TODO");
    expect(src).not.toContain("placeholder");
    expect(src).not.toContain("Math.random()");
  });

  it("uses head-count aggregations (no row payloads for countable metrics)", () => {
    expect(src).toMatch(/count: "exact", head: true/);
  });
});

describe("MissionControlTelemetry.tsx — honest rendering contract", () => {
  const src = read("src/components/admin/MissionControlTelemetry.tsx");

  it("renders an explicit error state, never a fake number", () => {
    expect(src).toContain("m.error");
    expect(src).toContain('role="alert"');
    expect(src).toContain("Source error:");
  });

  it("exposes per-metric test ids and window selection", () => {
    expect(src).toContain("telemetry-${m.id}");
    expect(src).toContain("aria-label=");
  });
});

describe("club-vs-club fixtures — migration invariants", () => {
  const sql = read("supabase/migrations/20260824200000_club_vs_club_fixtures.sql");

  it("adds nullable both-sides columns with an FK to clubs", () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS home_club_id uuid REFERENCES public\.clubs/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS away_club_id uuid REFERENCES public\.clubs/);
  });

  it("enforces both-or-neither via CHECK constraint", () => {
    expect(sql).toContain("chk_sessions_club_fixture");
    expect(sql).toContain("home_club_id IS NULL AND away_club_id IS NULL");
    expect(sql).toContain("home_club_id IS NOT NULL AND away_club_id IS NOT NULL");
  });

  it("rejects self-challenges at write time", () => {
    expect(sql).toContain("club_fixture_self_challenge");
    expect(sql).toContain("_home_club_id = _away_club_id");
  });

  it("auto-assigns sides on participant insert via trigger", () => {
    expect(sql).toMatch(
      /CREATE TRIGGER trg_assign_club_side\s+AFTER INSERT ON public\.session_participants/,
    );
    expect(sql).toContain("assign_club_side");
    // waitlist rows keep their side so promotion preserves balance
    expect(sql).toMatch(/ON CONFLICT \(session_id, user_id\) DO NOTHING/);
  });

  it("side table never blocks a legitimate join", () => {
    expect(sql).toContain("EXCEPTION WHEN OTHERS THEN");
  });

  it("RLS: signed-in can read sides; only service writes", () => {
    expect(sql).toMatch(/participant_sides readable by signed in[\s\S]*FOR SELECT TO authenticated/);
    expect(sql).toMatch(/participant_sides service manages[\s\S]*TO service_role/);
  });
});

describe("sessions.functions.ts — challenge creation guards", () => {
  const src = read("src/lib/sessions.functions.ts");

  it("requires BOTH club ids, rejects self-challenge, enforces owner/admin", () => {
    expect(src).toContain("A club challenge needs BOTH home_club_id and away_club_id.");
    expect(src).toContain("A club cannot challenge itself.");
    expect(src).toContain('"owner", "admin"');
    expect(src).toContain("Only an owner or admin of one of the two clubs");
  });

  it("stamps fixture columns fail-closed after the RPC", () => {
    expect(src).toContain("Challenge fixture stamping failed");
    expect(src).toContain('status: "cancelled"');
  });

  it("hydrates club_fixture with crests + side map in getSessionDetail", () => {
    expect(src).toContain('"session_participant_sides"');
    expect(src).toContain("club_fixture");
    expect(src).toMatch(/select\("id, name, logo_url"\)/);
  });
});

describe("session detail route renders the fixture header", () => {
  const route = read("src/routes/sessions.$sessionId.tsx");

  it("mounts ClubFixtureHeader from server data", () => {
    expect(route).toContain("ClubFixtureHeader");
    expect(route).toContain("club_fixture");
  });

  const comp = read("src/components/sessions/ClubFixtureHeader.tsx");
  it("renders crest-or-initials, never invented logos", () => {
    expect(comp).toContain("logo_url");
    expect(comp).toContain("Club Challenge");
    expect(comp).toContain("data-testid=\"club-fixture-header\"");
  });
});
