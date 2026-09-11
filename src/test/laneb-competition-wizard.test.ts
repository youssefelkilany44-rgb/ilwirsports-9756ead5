/**
 * LANE B — competition creation wizard: WHAT first, then only relevant fields.
 */
import { describe, it, expect } from "vitest";
import {
  isCompetitionKind,
  visibleFieldsFor,
  fieldsForStep,
  validateStep,
  reviewReady,
  requiresConfirmation,
  IRREVERSIBLE_OPS,
  KIND_LABEL,
} from "@/lib/competition-wizard";

describe("wizard type-first gate", () => {
  it("accepts exactly flex/team/tournament", () => {
    expect(isCompetitionKind("flex")).toBe(true);
    expect(isCompetitionKind("team")).toBe(true);
    expect(isCompetitionKind("tournament")).toBe(true);
    expect(isCompetitionKind("league")).toBe(false);
    expect(isCompetitionKind(null)).toBe(false);
  });
  it("labels all three kinds", () => {
    expect(KIND_LABEL.flex).toBe("Flex League");
    expect(KIND_LABEL.team).toBe("Team League");
    expect(KIND_LABEL.tournament).toBe("Tournament");
  });
});

describe("field visibility — only relevant fields per format", () => {
  it("flex never sees team/tournament-only fields", () => {
    const f = visibleFieldsFor("flex");
    for (const banned of [
      "roster_min",
      "roster_max",
      "max_teams",
      "tournament_format",
      "seed_policy",
      "max_entrants",
    ] as const) {
      expect(f).not.toContain(banned);
    }
    expect(f).toContain("flex_mode");
  });
  it("team never sees flex/tournament-only fields", () => {
    const f = visibleFieldsFor("team");
    for (const banned of [
      "flex_mode",
      "level_policy",
      "tournament_format",
      "seed_policy",
      "max_entrants",
    ] as const) {
      expect(f).not.toContain(banned);
    }
    expect(f).toContain("roster_min");
  });
  it("tournament never sees flex/team-only fields", () => {
    const f = visibleFieldsFor("tournament");
    for (const banned of [
      "flex_mode",
      "roster_min",
      "roster_max",
      "max_teams",
      "fixture_policy",
    ] as const) {
      expect(f).not.toContain(banned);
    }
    expect(f).toContain("seed_policy");
  });
  it("step 1 (type) reveals no data fields — the maze stops here", () => {
    expect(fieldsForStep("flex", 1)).toEqual([]);
    expect(fieldsForStep("team", 1)).toEqual([]);
    expect(fieldsForStep("tournament", 1)).toEqual([]);
  });
});

describe("per-step validation is fail-closed", () => {
  it("team step 3 refuses roster_min > roster_max", () => {
    const c = validateStep("team", 3, {
      roster_min: 11,
      roster_max: 7,
      max_teams: 8,
      season_start: "2026-10-01",
      season_end: "2026-12-01",
    });
    expect(c.ok).toBe(false);
  });
  it("step 5 refuses a backwards registration window", () => {
    const c = validateStep("flex", 5, {
      registration_open: "2026-12-01",
      registration_close: "2026-10-01",
    });
    expect(c.ok).toBe(false);
  });
  it("reviewReady passes only when steps 2–4 are complete", () => {
    expect(reviewReady("tournament", {}).ok).toBe(false);
    const full = {
      name: "Raya Cup",
      sport: "padel",
      city: "Kuala Lumpur",
      tournament_format: "single_elim",
      seed_policy: "ranked",
      max_entrants: 16,
      registration_open: "2026-10-01",
      registration_close: "2026-10-20",
    };
    expect(reviewReady("tournament", full).ok).toBe(true);
  });
});

describe("irreversible ops need confirmation", () => {
  it("every irreversible op requires confirmation", () => {
    for (const { op } of IRREVERSIBLE_OPS) expect(requiresConfirmation(op)).toBe(true);
    expect(IRREVERSIBLE_OPS.map((r) => r.op)).toContain("safe_delete");
    expect(IRREVERSIBLE_OPS.map((r) => r.op)).toContain("designed_refund");
  });
});
