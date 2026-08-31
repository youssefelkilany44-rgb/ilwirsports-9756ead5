/**
 * Empty and broken are different states.
 *
 * The defect this guards: nine parallel reads in getClubDetail destructured
 * `{ data }` and discarded every error, so an RLS rejection rendered as a
 * truthful-looking zero. Constitution v1.1.0 Principle V.
 */
import { describe, it, expect } from "vitest";
import {
  toSection,
  sectionState,
  unavailableSection,
  isTrulyEmpty,
  isUnavailable,
  emptyAction,
} from "@/lib/club-sections";

const CLUB = "club-123";

describe("toSection — a healthy read", () => {
  it("is ready when rows came back", () => {
    const s = toSection({ data: [{ id: "a" }], error: null });
    expect(s.state).toBe("ready");
    expect(s.reason).toBeUndefined();
    expect(s.data).toHaveLength(1);
  });

  it("is empty when the club genuinely has none", () => {
    const s = toSection({ data: [], error: null });
    expect(s.state).toBe("empty");
    expect(s.reason).toBeUndefined();
  });

  it("treats a null payload as empty, not as a failure", () => {
    expect(toSection({ data: null, error: null }).state).toBe("empty");
  });
});

describe("toSection — a rejected read is never absence", () => {
  it("surfaces permission denied as failed", () => {
    const s = toSection({ data: null, error: { code: "42501", message: "permission denied" } });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("failed");
  });

  it("surfaces a network failure as failed", () => {
    const s = toSection({ data: null, error: { message: "network down" } });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("failed");
  });

  it("surfaces a constraint violation as failed", () => {
    expect(toSection({ data: null, error: { code: "23505" } }).reason).toBe("failed");
  });

  it("NEVER renders a rejected read as empty", () => {
    const s = toSection({ data: null, error: { code: "42501" } });
    expect(s.state).not.toBe("empty");
    expect(isTrulyEmpty(s)).toBe(false);
    expect(isUnavailable(s)).toBe(true);
  });

  it("does not let stale rows survive an error", () => {
    const s = toSection({ data: [{ id: "a" }], error: { code: "42501" } });
    expect(s.state).toBe("unavailable");
    expect(s.data).toBeNull();
  });
});

describe("toSection — an unshipped migration is not a failure", () => {
  it("maps a missing table to unshipped", () => {
    const s = toSection({
      data: null,
      error: { code: "42P01", message: 'relation "league_teams" does not exist' },
    });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("unshipped");
  });

  it("maps a missing column to unshipped — the league_teams.club_id window", () => {
    const s = toSection({
      data: null,
      error: { code: "42703", message: 'column "club_id" does not exist' },
    });
    expect(s.reason).toBe("unshipped");
  });

  it("keeps unshipped and failed apart", () => {
    const unshipped = toSection({ data: null, error: { code: "42703" } });
    const failed = toSection({ data: null, error: { code: "42501" } });
    expect(unshipped.reason).not.toBe(failed.reason);
  });
});

describe("toSection — silent RLS filtering is classified as restricted when trustEmpty is false", () => {
  it("classifies empty array with trustEmpty: false as restricted", () => {
    const s = toSection({ data: [], error: null }, { trustEmpty: false });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("restricted");
    expect(s.data).toBeNull();
  });

  it("classifies null data with trustEmpty: false as restricted", () => {
    const s = toSection({ data: null, error: null }, { trustEmpty: false });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("restricted");
  });

  it("leaves non-empty array as ready even with trustEmpty: false", () => {
    const s = toSection({ data: [{ id: "row-1" }], error: null }, { trustEmpty: false });
    expect(s.state).toBe("ready");
    expect(s.reason).toBeUndefined();
    expect(s.data).toHaveLength(1);
  });

  it("still surfaces real database errors as failed even with trustEmpty: false", () => {
    const s = toSection(
      { data: null, error: { code: "42501", message: "permission denied" } },
      { trustEmpty: false },
    );
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("failed");
  });

  it("still surfaces unshipped migration as unshipped with trustEmpty: false", () => {
    const s = toSection(
      { data: null, error: { code: "42703", message: 'column "x" does not exist' } },
      { trustEmpty: false },
    );
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("unshipped");
  });
});

describe("helpers", () => {
  it("sectionState agrees with toSection", () => {
    expect(sectionState({ data: [], error: null })).toBe("empty");
    expect(sectionState({ data: [], error: null }, { trustEmpty: false })).toBe("unavailable");
    expect(sectionState({ data: null, error: { code: "42501" } })).toBe("unavailable");
  });

  it("unavailableSection supports restricted", () => {
    expect(unavailableSection().reason).toBe("failed");
    expect(unavailableSection("unshipped").reason).toBe("unshipped");
    expect(unavailableSection("restricted").reason).toBe("restricted");
  });
});

describe("emptyAction — Principle IX, name the next action", () => {
  it("offers an owner something to create in every creatable section", () => {
    for (const s of ["sessions", "competitions", "teams", "announcements"] as const) {
      const action = emptyAction(s, "owner", CLUB);
      expect(action, `${s} must offer an owner an action`).not.toBeNull();
      expect(action!.label.length).toBeGreaterThan(0);
      expect(action!.to.startsWith("/")).toBe(true);
    }
  });

  it("offers an admin the same actions as an owner", () => {
    expect(emptyAction("competitions", "admin", CLUB)).toEqual(
      emptyAction("competitions", "owner", CLUB),
    );
  });

  it("offers a visitor nothing to create", () => {
    for (const s of ["sessions", "competitions", "teams", "announcements"] as const) {
      expect(emptyAction(s, "visitor", CLUB)).toBeNull();
    }
  });

  it("offers a plain member nothing to create", () => {
    expect(emptyAction("competitions", "member", CLUB)).toBeNull();
  });

  it("offers nothing while authority is indeterminate", () => {
    expect(emptyAction("competitions", "indeterminate", CLUB)).toBeNull();
  });

  it("does not invent a call to action for rankings, which are earned", () => {
    expect(emptyAction("rankings", "owner", CLUB)).toBeNull();
  });

  it("routes every action to a path that exists at 09a65b33b", () => {
    const known = [
      `/clubs/${CLUB}/manage`,
      `/clubs/${CLUB}/room`,
      "/leagues",
      "/leagues/new",
      "/tournaments",
      "/tournaments/new",
    ];
    for (const s of ["sessions", "competitions", "teams", "roster", "announcements"] as const) {
      const action = emptyAction(s, "owner", CLUB);
      if (action) expect(known, `${s} -> ${action.to}`).toContain(action.to);
    }
  });
});
