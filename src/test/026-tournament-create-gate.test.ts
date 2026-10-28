/**
 * 026 N1 / T011 — a club-scoped tournament obeys the owner's switch.
 *
 * `/tournaments/new?clubId=…` used to create a tournament for any club the
 * caller administered, whatever `clubs_may_create_leagues` said. The league
 * path was already gated (LG-2); this pins the same rule on the tournament
 * path, and pins that it is the same switch rather than a second one that can
 * drift.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLUB_TOURNAMENT_REFUSED_MESSAGE,
  decideClubTournamentCreate,
} from "@/lib/tournaments/club-tournament-create";
import { CLUB_CREATE_FLAG_KEY } from "@/lib/leagues/club-league-create";

const SOURCE = readFileSync(
  path.join(process.cwd(), "src/lib/tournaments.functions.ts"),
  "utf8",
);

function createBody(): string {
  const start = SOURCE.indexOf("export const createTournament =");
  expect(start).toBeGreaterThan(-1);
  const after = SOURCE.slice(start);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("decideClubTournamentCreate", () => {
  it("lets competition staff through, whatever the switch says", () => {
    expect(decideClubTournamentCreate({ isStaff: true, flagOn: false })).toEqual({
      allowed: true,
      via: "staff",
    });
  });

  it("lets a club admin through while the switch is ON", () => {
    expect(decideClubTournamentCreate({ isStaff: false, flagOn: true })).toEqual({
      allowed: true,
      via: "club",
    });
  });

  it("refuses a club admin while the switch is OFF", () => {
    expect(decideClubTournamentCreate({ isStaff: false, flagOn: false })).toEqual({
      allowed: false,
      reason: "clubs_may_not_create",
    });
  });
});

describe("createTournament wiring", () => {
  const body = createBody();

  it("asks the gate before it writes", () => {
    expect(body).toContain("decideClubTournamentCreate({");
    const gateAt = body.indexOf("decideClubTournamentCreate({");
    const writeAt = body.indexOf('.from("tournaments")');
    expect(gateAt).toBeGreaterThan(-1);
    expect(writeAt).toBeGreaterThan(gateAt);
  });

  it("throws the fixed message instead of a driver error", () => {
    expect(body).toContain("CLUB_TOURNAMENT_REFUSED_MESSAGE");
    expect(CLUB_TOURNAMENT_REFUSED_MESSAGE).toBe(
      "Tournaments for a club are created by ILWIR. Your club can still enter a league.",
    );
  });

  it("reads the same switch as the league gate", () => {
    expect(body).toContain("readClubCreateFlag(");
    expect(CLUB_CREATE_FLAG_KEY).toBe("clubs_may_create_leagues");
  });

  it("only gates a club-scoped create — a personal tournament is untouched", () => {
    // The gate lives inside `if (data.club_id)`. A direct tournament by an
    // approved organizer keeps the old path.
    const clubBlock = body.slice(body.indexOf("if (data.club_id)"));
    const gateAt = clubBlock.indexOf("decideClubTournamentCreate({");
    const roleCheckAt = clubBlock.indexOf("You must be a club owner or admin");
    expect(roleCheckAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(roleCheckAt);
  });
});
