import { describe, expect, it } from "vitest";
import {
  CLUB_TABS,
  belongsInMyClubs,
  clubRoleLabel,
  isDirectoryHub,
  cityFilters,
  clubActivity,
  clubLocationLabel,
  clubTabKind,
  isClubTab,
  nextSessionLabel,
  sortForExplore,
  sportFilters,
  type ClubCardData,
} from "@/lib/club-directory";

const NOW = new Date("2026-08-28T04:00:00.000Z"); // 12:00 noon in Kuala Lumpur

function club(over: Partial<ClubCardData> = {}): ClubCardData {
  return { id: over.id ?? "c1", name: over.name ?? "Club", ...over };
}

describe("clubTabKind", () => {
  it("keeps the public directory in its own segment, not mixed into explore", () => {
    // The ~113 rows are public meeting hubs: owned by nobody, open to anyone.
    // They are a third KIND of club, so they get a third segment. Folding them
    // into explore is what made the tab read as a maze; hiding them entirely
    // made the in-app half of the SEO surface unreachable.
    expect(clubTabKind("hubs")).toBe("directory");
  });

  it("keeps founder-led chapters out of the directory slice", () => {
    expect(clubTabKind("mine")).toBe("community");
    expect(clubTabKind("explore")).toBe("community");
  });

  it("exposes exactly the segments the tab renders", () => {
    expect([...CLUB_TABS]).toEqual(["mine", "explore", "hubs"]);
  });

  it("gives every segment its own slice — no two segments answer the same question", () => {
    const seen = new Set(CLUB_TABS.map((tab) => `${tab}:${clubTabKind(tab)}`));
    expect(seen.size).toBe(CLUB_TABS.length);
  });

  it("rejects anything that is not a segment", () => {
    expect(isClubTab("explore")).toBe(true);
    expect(isClubTab("hubs")).toBe(true);
    expect(isClubTab("directory")).toBe(false);
    expect(isClubTab(undefined)).toBe(false);
    expect(isClubTab(3)).toBe(false);
  });
});

describe("every segment has copy in every language", () => {
  it("defines tab, heading and empty-state keys for all three segments", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(
      resolve(process.cwd(), "src/lib/i18n-domain-resources.ts"),
      "utf8",
    );
    // 7 locales. A missing key renders the raw key on screen -- the exact bug
    // that put "chats.filter.all" in front of users.
    for (const tab of CLUB_TABS) {
      for (const key of [
        `clubs.tab.${tab}`,
        `clubs.heading.${tab}`,
        // The one-line explainer under each heading. A missing locale renders
        // the literal key "clubs.blurb.hubs" where the explanation should be.
        `clubs.blurb.${tab}`,
        `clubs.empty.${tab}.title`,
        `clubs.empty.${tab}.body`,
      ]) {
        const count = src.split(`"${key}"`).length - 1;
        expect(count, `${key} defined in ${count} locales`).toBe(7);
      }
    }
  });
});

describe("clubLocationLabel", () => {
  it("prefers the city a player would drive to over the state", () => {
    expect(clubLocationLabel({ city: "Subang Jaya", region: "Selangor" })).toBe("Subang Jaya");
  });

  it("falls back to the region when the club has no city", () => {
    expect(clubLocationLabel({ city: null, region: "Selangor" })).toBe("Selangor");
    expect(clubLocationLabel({ city: "   ", region: "Selangor" })).toBe("Selangor");
  });

  it("returns null rather than an empty separator when it has neither", () => {
    expect(clubLocationLabel({ city: null, region: null })).toBeNull();
    expect(clubLocationLabel({ city: "", region: "  " })).toBeNull();
  });
});

describe("nextSessionLabel", () => {
  it("buckets a session later the same KL day as today", () => {
    // 20:00 KL on 2026-08-28
    const label = nextSessionLabel("2026-08-28T12:00:00.000Z", NOW);
    expect(label).toEqual({ kind: "today", time: "20:00" });
  });

  it("calls a session after KL midnight tomorrow, not today", () => {
    // 00:30 KL on 2026-08-29 is only 12.5h away but is a different calendar day
    const label = nextSessionLabel("2026-08-28T16:30:00.000Z", NOW);
    expect(label).toEqual({ kind: "tomorrow", time: "00:30" });
  });

  it("keeps a session 23 hours out as tomorrow rather than today", () => {
    const label = nextSessionLabel("2026-08-29T03:00:00.000Z", NOW);
    expect(label?.kind).toBe("tomorrow");
  });

  it("shows a date for anything beyond tomorrow", () => {
    const label = nextSessionLabel("2026-09-03T12:00:00.000Z", NOW);
    expect(label).toEqual({ kind: "date", date: "3 Sept", time: "20:00" });
  });

  it("ignores sessions that have already started", () => {
    expect(nextSessionLabel("2026-08-28T03:59:00.000Z", NOW)).toBeNull();
  });

  it("returns null for missing or unparseable timestamps instead of throwing", () => {
    expect(nextSessionLabel(null, NOW)).toBeNull();
    expect(nextSessionLabel(undefined, NOW)).toBeNull();
    expect(nextSessionLabel("", NOW)).toBeNull();
    expect(nextSessionLabel("not-a-date", NOW)).toBeNull();
  });

  it("reads the KL calendar, not the machine's timezone", () => {
    // 17:00 UTC on the 28th is already the 29th in KL (+8).
    const label = nextSessionLabel("2026-08-28T17:00:00.000Z", NOW, "Asia/Kuala_Lumpur");
    expect(label?.kind).toBe("tomorrow");
    // The same instant is still the 28th in London.
    const uk = nextSessionLabel("2026-08-28T17:00:00.000Z", NOW, "Europe/London");
    expect(uk?.kind).toBe("today");
  });
});

describe("clubActivity", () => {
  it("treats a scheduled session as proof the club is alive", () => {
    const c = club({ next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" } });
    expect(clubActivity(c, NOW)).toBe("playing");
  });

  it("ranks a real fixture above a recruiting flag", () => {
    const c = club({
      is_recruiting: true,
      next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" },
    });
    expect(clubActivity(c, NOW)).toBe("playing");
  });

  it("does not count a session that has already passed as playing", () => {
    const c = club({
      is_recruiting: true,
      next_session: { id: "s", title: "Futsal", start_at: "2026-08-01T12:00:00Z" },
    });
    expect(clubActivity(c, NOW)).toBe("recruiting");
  });

  it("calls a club with no fixture and no recruiting flag quiet", () => {
    expect(clubActivity(club(), NOW)).toBe("quiet");
  });
});

describe("sortForExplore", () => {
  const playing = club({
    id: "playing",
    next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" },
  });
  const recruiting = club({ id: "recruiting", is_recruiting: true });
  const quiet = club({ id: "quiet" });

  it("floats clubs that are actually playing above big dormant ones", () => {
    expect(sortForExplore([quiet, recruiting, playing], NOW).map((c) => c.id)).toEqual([
      "playing",
      "recruiting",
      "quiet",
    ]);
  });

  it("is stable inside a band, so the server's member_count order survives", () => {
    const a = club({ id: "a" });
    const b = club({ id: "b" });
    const c = club({ id: "c" });
    expect(sortForExplore([a, b, c], NOW).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the array it was given", () => {
    const input = [quiet, playing];
    sortForExplore(input, NOW);
    expect(input.map((c) => c.id)).toEqual(["quiet", "playing"]);
  });

  it("handles an empty list", () => {
    expect(sortForExplore([], NOW)).toEqual([]);
  });
});

describe("filter rails", () => {
  it("collects distinct sports without duplicating one that appears twice", () => {
    const rows = [
      club({ id: "1", sport: { id: "s1", name: "Futsal" } }),
      club({ id: "2", sport: { id: "s1", name: "Futsal" } }),
      club({ id: "3", sport: { id: "s2", name: "Padel" } }),
      club({ id: "4", sport: { id: null, name: "Broken" } }),
      club({ id: "5" }),
    ];
    expect(sportFilters(rows)).toEqual([
      { id: "s1", name: "Futsal" },
      { id: "s2", name: "Padel" },
    ]);
  });

  it("caps the sport rail so it never overflows the pill row", () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      club({ id: String(i), sport: { id: "s" + i, name: "Sport " + i } }),
    );
    expect(sportFilters(rows)).toHaveLength(8);
    expect(sportFilters(rows, 3)).toHaveLength(3);
  });

  it("collects distinct cities and drops blanks", () => {
    const rows = [
      club({ id: "1", city: "Subang Jaya" }),
      club({ id: "2", city: "Subang Jaya" }),
      club({ id: "3", city: "  " }),
      club({ id: "4", city: null }),
      club({ id: "5", city: "Bangsar" }),
    ];
    expect(cityFilters(rows)).toEqual(["Subang Jaya", "Bangsar"]);
  });
});

describe("isDirectoryHub", () => {
  it("treats a pre-migration NULL as a hub, matching the server filter", () => {
    // Every row written before 20260828140000 is a seed hub. Reading NULL as
    // "community" would put an OWNER badge back on all 113.
    expect(isDirectoryHub({ listing_kind: null })).toBe(true);
    expect(isDirectoryHub({})).toBe(true);
  });

  it("recognises a real community club", () => {
    expect(isDirectoryHub({ listing_kind: "community" })).toBe(false);
  });

  it("recognises an explicit directory row", () => {
    expect(isDirectoryHub({ listing_kind: "directory" })).toBe(true);
  });
});

describe("clubRoleLabel", () => {
  it("uses the same words the member list uses", () => {
    expect(clubRoleLabel("owner")).toBe("Captain");
    expect(clubRoleLabel("admin")).toBe("Vice-captain");
    expect(clubRoleLabel("member")).toBe("Member");
  });

  it("returns null for a role with no member-facing name, rather than the raw enum", () => {
    // The card used to print `club.role` directly, so a new enum value would
    // land on screen as "PENDING_INVITE".
    expect(clubRoleLabel("pending_invite")).toBeNull();
    expect(clubRoleLabel(null)).toBeNull();
    expect(clubRoleLabel(undefined)).toBeNull();
  });
});

describe("the card never prints a raw role enum", () => {
  it("routes club.role through clubRoleLabel", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(
      resolve(process.cwd(), "src/components/clubs/ClubCard.tsx"),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).toContain("clubRoleLabel(club.role)");
    expect(src).not.toMatch(/\{\s*club\.role\s*\}/);
  });

  it("hides the role badge on a directory hub", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(
      resolve(process.cwd(), "src/components/clubs/ClubCard.tsx"),
      "utf8",
    );
    // The hub check is hoisted to a `hub` const the whole card shares (CTA
    // pill, "Public Hub" tag, role badge gate all read it).
    expect(src).toContain("const hub = isDirectoryHub(club);");
    expect(src).toContain("!hub && clubRoleLabel(club.role)");
  });
});

describe("both club lists project what the card reads", () => {
  it("selects listing_kind, or every hub renders as somebody's club", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");
    // Both the browse list and the joined list -- the joined one is where the
    // owner sees all 113.
    const selects = src.match(/listing_kind/g) ?? [];
    expect(selects.length).toBeGreaterThanOrEqual(2);
    expect(src).toContain("reliability_pct, listing_kind, sport:sports");
  });
});

describe("belongsInMyClubs", () => {
  it("drops the automatic owner membership the seed created on every hub", () => {
    // ~113 of these. They are why the tab opened on "MINE 112", all OWNER.
    expect(belongsInMyClubs({ role: "owner", listing_kind: "directory" })).toBe(false);
    expect(belongsInMyClubs({ role: "owner", listing_kind: null })).toBe(false);
  });

  it("KEEPS a hub someone actually joined", () => {
    // A public meeting hub is joinable by anyone. Dropping every hub would have
    // broken joining while looking like it fixed the badge.
    expect(belongsInMyClubs({ role: "member", listing_kind: "directory" })).toBe(true);
    expect(belongsInMyClubs({ role: "admin", listing_kind: "directory" })).toBe(true);
  });

  it("never touches a real community club", () => {
    for (const role of ["owner", "admin", "member"]) {
      expect(belongsInMyClubs({ role, listing_kind: "community" })).toBe(true);
    }
  });

  it("keeps a membership with no role rather than guessing", () => {
    expect(belongsInMyClubs({ listing_kind: "directory" })).toBe(true);
  });
});

describe("my-clubs list applies that rule server-side", () => {
  it("routes listMyClubs rows through belongsInMyClubs", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");
    expect(src).toContain("belongsInMyClubs({ role: m.role");
  });
});

describe("the empty state is never a dead end", () => {
  it("offers hubs, which always has rows, instead of chaining into an empty Explore", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(process.cwd(), "src/routes/_tabs.clubs.tsx"), "utf8");
    expect(src).toContain('setTab("hubs")');
    // Migration 20260828140000 backfilled every existing club to 'directory',
    // so "go to Explore" led to a second empty screen.
    expect(src).not.toContain('setTab("explore")');
  });

  it("has the hubs CTA in every language", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(process.cwd(), "src/lib/i18n-domain-resources.ts"), "utf8");
    expect(src.split('"clubs.hubsCta"').length - 1).toBe(7);
  });
});
