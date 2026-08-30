/**
 * Flex ladder deep links.
 *
 * Every flex notification pointed at `/leagues/season/<seasonId>` — a path
 * that has never existed in the route tree. `notifications.tsx` navigates
 * straight to the stored url, so tapping any flex notification landed on
 * not-found. These tests pin both halves: the helpers build the real paths,
 * and the routes those paths name actually exist.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FLEX_LINK_FALLBACK,
  flexLeagueConsolePath,
  flexLeaguePath,
  flexMatchPath,
} from "@/lib/flex-links";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const LEAGUE = "11111111-1111-4111-8111-111111111111";
const MATCH = "22222222-2222-4222-8222-222222222222";

describe("flexMatchPath", () => {
  it("points at the match card a player can actually open", () => {
    expect(flexMatchPath(LEAGUE, MATCH)).toBe(`/flexmatch/${LEAGUE}/${MATCH}`);
  });

  it("falls back to the leagues list rather than a path we know is dead", () => {
    expect(flexMatchPath(null, MATCH)).toBe(FLEX_LINK_FALLBACK);
    expect(flexMatchPath(undefined, MATCH)).toBe(FLEX_LINK_FALLBACK);
    expect(flexMatchPath("", MATCH)).toBe(FLEX_LINK_FALLBACK);
  });

  it("falls back when the match is missing too", () => {
    expect(flexMatchPath(LEAGUE, "")).toBe(FLEX_LINK_FALLBACK);
  });

  it("never builds a season-scoped path", () => {
    expect(flexMatchPath(LEAGUE, MATCH)).not.toContain("/season/");
  });
});

describe("flexLeaguePath", () => {
  it("uses the league id, which is what the route is keyed by", () => {
    expect(flexLeaguePath(LEAGUE)).toBe(`/leagues/${LEAGUE}`);
  });

  it("falls back when the league cannot be resolved", () => {
    expect(flexLeaguePath(null)).toBe(FLEX_LINK_FALLBACK);
    expect(flexLeaguePath("")).toBe(FLEX_LINK_FALLBACK);
  });
});

describe("flexLeagueConsolePath", () => {
  it("opens the organizer console on the tab that needs attention", () => {
    expect(flexLeagueConsolePath(LEAGUE, "disputes")).toBe(
      `/leagues/${LEAGUE}/console?tab=disputes`,
    );
  });

  it("omits the query when no tab is asked for", () => {
    expect(flexLeagueConsolePath(LEAGUE)).toBe(`/leagues/${LEAGUE}/console`);
  });

  it("falls back when the league cannot be resolved", () => {
    expect(flexLeagueConsolePath(null, "disputes")).toBe(FLEX_LINK_FALLBACK);
  });
});

describe("the destinations exist", () => {
  const routeTree = read("src/routeTree.gen.ts");

  it.each(["/flexmatch/$leagueId/$matchId", "/leagues/$leagueId", "/leagues/$leagueId/console"])(
    "%s is a real route",
    (path) => {
      expect(routeTree).toContain(`'${path}'`);
    },
  );

  it("the season path the old links used is NOT a route", () => {
    expect(routeTree).not.toContain("/leagues/season");
  });
});

describe("no flex notification links by season", () => {
  const flex = read("src/lib/flex-leagues.functions.ts");

  it("the dead season path is gone from the flex server functions", () => {
    expect(flex).not.toContain("/leagues/season/");
  });

  it("no notification url in the file is a hand-built path", () => {
    // A `url:` whose value opens with a literal "/" is a path written by hand,
    // which is exactly how the season path survived nine call sites.
    const urls = flex.match(/^\s*url: .*$/gm) ?? [];
    expect(urls.filter((line) => /url: *[`"']\//.test(line))).toEqual([]);
  });

  it("every flex notification goes through a helper", () => {
    const viaHelper = (
      flex.match(/flexMatchPath\(|flexLeaguePath\(|flexLeagueConsolePath\(/g) ?? []
    ).length;
    // 9 notification sites, plus the 3 imports.
    expect(viaHelper).toBeGreaterThanOrEqual(9);
  });

  it("the organizer link uses the league id, not the slug", () => {
    // `/leagues/$leagueId` resolves with .eq("id", leagueId) — a slug 404s.
    expect(flex).not.toContain("/leagues/${slug}");
  });
});

describe("no source file anywhere still links by season", () => {
  it("the dead path is gone from the whole app", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name);
        // src/test is excluded: these very assertions quote the dead path.
        if (entry.isDirectory()) {
          if (entry.name !== "test") walk(p);
        } else if (/\.tsx?$/.test(entry.name)) {
          // Strip comments first: flex-links.ts documents the dead path it
          // replaced, and a doc comment is not a link.
          const code = readFileSync(p, "utf8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/^\s*\/\/.*$/gm, "");
          if (code.includes("/leagues/season/")) offenders.push(p);
        }
      }
    };
    walk(resolve(process.cwd(), "src"));
    expect(offenders).toEqual([]);
  });
});

describe("the database builds the same links", () => {
  // confirm_flex_match_result writes two notifications of its own. It had the
  // same defect and, unlike the TypeScript, it is already applied in
  // production — see supabase/migrations/20260830233000_*.
  const fix = read("supabase/migrations/20260830233000_fix_flex_notification_deep_links.sql");

  it("resolves the league from the season instead of linking by season", () => {
    expect(fix).toContain("SELECT s.league_id INTO v_league");
  });

  it("builds the match link from the league id", () => {
    expect(fix).toContain("'/flexmatch/' || v_league::text || '/' || r.match_id::text");
  });

  it("sends the organizer to the console, not to a path that never existed", () => {
    expect(fix).toContain("'/leagues/' || v_league::text || '/console?tab=disputes'");
  });

  it("falls back to the leagues list when the league cannot be resolved", () => {
    expect(fix.match(/CASE WHEN v_league IS NULL THEN '\/leagues'/g) ?? []).toHaveLength(2);
  });

  it("backfills the links already sitting in inboxes", () => {
    expect(fix).toContain("UPDATE public.notifications n");
    expect(fix).toContain("UPDATE public.notification_history h");
  });

  it("only rewrites rows whose link is provably one of the dead shapes", () => {
    const rewrites =
      fix.match(/UPDATE public\.(?:notification_history|notifications)[\s\S]*?;/g) ?? [];
    expect(rewrites).toHaveLength(6);
    for (const r of rewrites) {
      expect(r).toMatch(/WHERE[\s\S]*(link|url) (=|LIKE) /);
    }
  });
});

describe("the other two dead links the route sweep turned up", () => {
  const fix = read("supabase/migrations/20260830233000_fix_flex_notification_deep_links.sql");
  const routeTree = read("src/routeTree.gen.ts");

  it("'Payout sent' now points at the payouts page that exists", () => {
    // /profile/earnings has never been a route. /me/organizing/payouts is
    // where src/lib/payouts.functions.ts already sends its own notifications.
    expect(fix).toContain("'/me/organizing/payouts'");
    expect(routeTree).toContain("'/me/organizing/payouts'");
  });

  it("the admin support alert lands on the inbox, not a thread path", () => {
    expect(fix).toContain("left(NEW.body, 140), '/admin/support'");
    expect(routeTree).toContain("'/admin/support'");
  });

  it("does not invent a thread search param admin.support.tsx never reads", () => {
    const page = read("src/routes/admin.support.tsx");
    expect(page).not.toContain("validateSearch");
    expect(fix).not.toContain("/admin/support?");
  });
});
