/**
 * Empty and broken are different states.
 *
 * The defect this guards: nine parallel reads in getClubDetail destructured
 * `{ data }` and discarded every error, so an RLS rejection rendered as a
 * truthful-looking zero. Constitution v1.1.0 Principle V.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

  // T102 — contract C2 row 4. PGRST200 (missing declared relationship) is the
  // FK-pending window for the `profiles:profiles(...)` embeds in getClubDetail
  // (club_rankings confirmed, club_members pending T005). It is neither 42P01
  // nor 42703, so without its own classification it rendered a red `failed`
  // where "not available yet" belongs. Must land BEFORE migration M1 — after
  // the FK exists this state is unobservable.
  it("maps PGRST200 (missing foreign key for an embed) to unavailable/unshipped", () => {
    const s = toSection({
      data: null,
      error: {
        code: "PGRST200",
        message: "Could not find a relationship between 'club_rankings' and 'profiles' in the schema cache",
        details: "Searched for a foreign key relationship between schemas.",
        hint: "Perhaps you meant the table reference 'profiles' instead of 'profiles'.",
      },
    });
    expect(s.state).toBe("unavailable");
    expect(s.reason).toBe("unshipped");
  });

  it("does not let PGRST200 render as empty or as a red failure", () => {
    const s = toSection({ data: null, error: { code: "PGRST200" } });
    expect(s.reason).not.toBe("failed");
    expect(isTrulyEmpty(s)).toBe(false);
    expect(isUnavailable(s)).toBe(true);
  });

  it("isRealReadFailure excludes PGRST200 and isMissingForeignKey classifies it", async () => {
    const { isMissingForeignKey, isRealReadFailure } = await import("@/lib/supabase-errors");
    const pgrst = { code: "PGRST200" };
    expect(isMissingForeignKey(pgrst)).toBe(true);
    expect(isRealReadFailure(pgrst)).toBe(false);
    // A genuinely real failure stays real.
    expect(isRealReadFailure({ code: "42501" })).toBe(true);
  });
});

// T152 — FR-156: empty/loading/failed/unavailable states translated in all
// seven locales. SectionStateView routes its copy through `section.state.*`.
describe("FR-156 — section state copy is translated in all seven locales", () => {
  const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;
  const STATE_KEYS = [
    "section.state.unshipped",
    "section.state.unshipped.desc",
    "section.state.restricted",
    "section.state.restricted.desc",
    "section.state.failed",
    "section.state.failed.desc",
    "section.state.emptyTitle",
    "section.state.retry",
  ];

  function dictFor(locale: string): string {
    const src = readFileSync(resolve(process.cwd(), "src/lib/i18n.tsx"), "utf8");
    const m = src.match(new RegExp(`const ${locale}: Dict = \\{`));
    expect(m, `dictionary for ${locale} not found`).toBeTruthy();
    const start = m!.index! + m![0].length;
    let depth = 1;
    let i = start;
    let inStr: string | null = null;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (inStr) {
        if (c === "\\") { i += 2; continue; }
        if (c === inStr) inStr = null;
      } else {
        if (c === "'" || c === '"' || c === "`") inStr = c;
        else if (c === "{") depth += 1;
        else if (c === "}") depth -= 1;
      }
      i += 1;
    }
    return src.slice(start, i - 1);
  }

  it.each(STATE_KEYS)("every dictionary carries %s", (key) => {
    for (const locale of LOCALES) {
      expect(dictFor(locale), `${locale} missing ${key}`).toContain(`"${key}"`);
    }
  });

  it("renders its copy through t(), not hardcoded strings", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/components/clubs/detail/SectionStateView.tsx"),
      "utf8",
    );
    expect(src).toContain("useI18n");
    for (const literal of ["Not available yet", "Restricted access", "Couldn't load this section", "Retry"]) {
      // The English words may appear only inside the dictionary, never in the
      // component's JSX.
      expect(src).not.toContain(`>${literal}<`);
      expect(src).not.toContain(`"${literal}"`);
    }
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
      `/clubs/${CLUB}/announcements/new`,
      `/clubs/${CLUB}/room`,
      // T132: the team wizard route ships with the wizard package (BLOCKED
      // on M4); this list is updated in the same change as emptyAction so
      // the two can never drift.
      `/clubs/${CLUB}/teams/new`,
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
