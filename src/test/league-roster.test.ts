/**
 * Team League rosters, matchday squads, and the two-hour lock.
 *
 * Before migration 20260831050000 a Team League team was a name and a captain
 * id. `league_teams` had no players and no roster table existed anywhere in
 * either competition product, so nothing a score sheet, a substitution or a
 * discipline record could attach to — sessions have had squads since
 * 20260626000803, competitions never did.
 *
 * The lock is what makes a squad mean anything competitively, and it is
 * enforced by a database trigger rather than by the server function, because
 * RLS grants captains direct writes on their own rows. These tests pin both
 * halves, and pin that the TypeScript window and the SQL window agree.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SQUAD_LOCK_MINUTES_BEFORE_KICKOFF,
  SQUAD_POSITIONS,
  squadAutoLockAt,
  squadLockLabel,
  squadLockState,
  squadShape,
  squadShapeLabel,
  squadWarnings,
} from "@/lib/league-roster";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260831050000_league_team_roster_and_squad_lock.sql");
const fns = read("src/lib/league-roster.functions.ts");

const KICKOFF = new Date("2026-09-05T14:00:00.000Z");
const at = (mins: number) => new Date(KICKOFF.getTime() + mins * 60_000);

describe("squadAutoLockAt", () => {
  it("is exactly two hours before kick-off", () => {
    expect(squadAutoLockAt(KICKOFF.toISOString())?.toISOString()).toBe(
      "2026-09-05T12:00:00.000Z",
    );
  });

  it("is null for an unscheduled fixture — there is nothing to count down to", () => {
    expect(squadAutoLockAt(null)).toBeNull();
    expect(squadAutoLockAt(undefined)).toBeNull();
  });

  it("is null rather than Invalid Date for junk", () => {
    expect(squadAutoLockAt("not a date")).toBeNull();
  });
});

describe("squadLockState", () => {
  it("is open well before kick-off", () => {
    const s = squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(-300) });
    expect(s.locked).toBe(false);
    expect(s.reason).toBe("open");
    expect(s.msUntilLock).toBe(180 * 60_000);
  });

  it("closes the instant the window opens, not a tick later", () => {
    expect(squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(-120) }).locked).toBe(
      true,
    );
    expect(squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(-121) }).locked).toBe(
      false,
    );
  });

  it("stays locked after kick-off has passed", () => {
    const s = squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(60) });
    expect(s.locked).toBe(true);
    expect(s.reason).toBe("kickoff_window");
  });

  it("a captain lock beats the clock, even months early", () => {
    const s = squadLockState({
      scheduledAt: KICKOFF,
      lockedAt: "2026-08-01T00:00:00.000Z",
      now: at(-10000),
    });
    expect(s.locked).toBe(true);
    expect(s.reason).toBe("captain_locked");
  });

  it("an unscheduled fixture never auto-locks — which is why a manual lock exists", () => {
    const s = squadLockState({ scheduledAt: null, lockedAt: null, now: at(0) });
    expect(s.locked).toBe(false);
    expect(s.reason).toBe("unscheduled");
    expect(s.msUntilLock).toBeNull();
  });
});

describe("squadLockLabel", () => {
  it.each([
    [-300, "Locks in 3h"],
    [-195, "Locks in 1h 15m"],
    [-150, "Locks in 30m"],
  ])("at %i minutes from kick-off reads %s", (offset, expected) => {
    const s = squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(offset) });
    expect(squadLockLabel(s)).toBe(expected);
  });

  it("distinguishes a captain lock from the kick-off window", () => {
    expect(
      squadLockLabel(squadLockState({ scheduledAt: KICKOFF, lockedAt: "x", now: at(-500) })),
    ).toBe("Locked by captain");
    expect(
      squadLockLabel(squadLockState({ scheduledAt: KICKOFF, lockedAt: null, now: at(-10) })),
    ).toBe("Locked for kick-off");
  });

  it("says so when there is no kick-off at all", () => {
    expect(squadLockLabel(squadLockState({ scheduledAt: null, lockedAt: null }))).toBe(
      "No kick-off set",
    );
  });
});

describe("squadShape", () => {
  const squad = [
    { position: "GK", isStarter: true },
    { position: "DEF", isStarter: true },
    { position: "DEF", isStarter: true },
    { position: null, isStarter: true },
    { position: "FWD", isStarter: false },
  ];

  it("counts starters only — the bench is not the shape of the team", () => {
    expect(squadShape(squad)).toEqual({ GK: 1, DEF: 2, MID: 0, FWD: 0, none: 1 });
  });

  it("treats an unknown position as unassigned rather than dropping the player", () => {
    expect(squadShape([{ position: "SWEEPER", isStarter: true }]).none).toBe(1);
  });

  it("reads back as a balance line", () => {
    expect(squadShapeLabel(squadShape(squad))).toBe("1 GK · 2 DEF · 1 unassigned");
  });

  it("says something rather than nothing for an empty sheet", () => {
    expect(squadShapeLabel(squadShape([]))).toBe("No starters named");
  });
});

describe("squadWarnings", () => {
  it("names the missing goalkeeper before kick-off, not at it", () => {
    expect(squadWarnings({ GK: 0, DEF: 4, MID: 4, FWD: 2, none: 0 }, 10)).toContain(
      "No goalkeeper named.",
    );
  });

  it("flags two keepers", () => {
    expect(squadWarnings({ GK: 2, DEF: 4, MID: 3, FWD: 1, none: 0 }, 10)).toContain(
      "2 goalkeepers named.",
    );
  });

  it("does not nag about a keeper when nobody is named at all", () => {
    const w = squadWarnings({ GK: 0, DEF: 0, MID: 0, FWD: 0, none: 0 }, 0);
    expect(w).toEqual(["No starters named yet."]);
  });

  it("is silent for a balanced sheet", () => {
    expect(squadWarnings({ GK: 1, DEF: 4, MID: 4, FWD: 2, none: 0 }, 11)).toEqual([]);
  });
});

describe("the database is the boundary, not the server function", () => {
  it("the lock window is defined once in SQL and mirrored in TypeScript", () => {
    expect(sql).toContain("SELECT interval '2 hours'");
    expect(SQUAD_LOCK_MINUTES_BEFORE_KICKOFF).toBe(120);
  });

  it("a trigger refuses every write to a locked squad", () => {
    expect(sql).toContain("BEFORE INSERT OR UPDATE OR DELETE ON public.league_fixture_squads");
    expect(sql).toContain("This matchday squad is locked and can no longer be changed");
    expect(sql).toContain("Matchday squads lock 2 hours before kick-off");
  });

  it("the trigger does not touch NEW on a DELETE, where it is unassigned", () => {
    expect(sql).toMatch(/IF TG_OP = 'DELETE' THEN\s+_team := OLD\.team_id;/);
  });

  it("a captain cannot name a player who is not on their own roster", () => {
    expect(sql).toContain("That player is not on this team''s roster");
  });

  it("a captain cannot name a squad in a fixture their team is not playing", () => {
    expect(sql).toContain("That team is not playing in this fixture");
  });

  it("writes are scoped to the captain, the organizer, or an admin", () => {
    expect(sql).toContain("public.is_league_team_captain(team_id, auth.uid())");
    expect(sql).toContain("public.is_league_team_organizer(team_id, auth.uid())");
    expect(sql).toContain("public.has_role(auth.uid(), 'admin'::public.app_role)");
  });

  it("a player can always take themselves off a roster", () => {
    expect(sql).toContain('CREATE POLICY "league roster self leave"');
    expect(sql).toContain("USING (user_id = auth.uid())");
  });

  it("shirt numbers are unique per team but many may be blank", () => {
    expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS league_team_players_shirt_uniq");
    expect(sql).toContain("WHERE shirt_number IS NOT NULL");
  });

  it("a player is named at most once per fixture", () => {
    expect(sql).toContain("UNIQUE (fixture_id, user_id)");
  });

  it("existing teams start with their captain already on the roster", () => {
    expect(sql).toContain("INSERT INTO public.league_team_players (team_id, user_id, added_by)");
    expect(sql).toContain("ON CONFLICT (team_id, user_id) DO NOTHING");
  });

  it("positions are constrained to the four the UI offers", () => {
    for (const p of SQUAD_POSITIONS) expect(sql).toContain(`'${p}'`);
    expect(sql).toContain("position IN ('GK','DEF','MID','FWD')");
  });
});

describe("the server functions", () => {
  it("refuse anyone who is not captain, organizer or admin", () => {
    expect(fns).toContain("ROSTER_FORBIDDEN_MESSAGE");
    expect(fns).toContain("async function assertRosterManager");
  });

  it("fail closed when an RLS-denied update reports zero rows", () => {
    expect(fns).toContain("if (count !== 1) throw new Error(ROSTER_FORBIDDEN_MESSAGE);");
  });

  it("say what a captain should do about the lock instead of leaking a Postgres error", () => {
    expect(fns).toContain("Squads lock 2 hours before kick-off — this one is closed.");
    expect(fns).toContain("Ask the organizer to reopen it.");
  });

  it("turn a shirt-number collision into a sentence", () => {
    expect(fns).toContain("league_team_players_shirt_uniq");
    expect(fns).toContain("is already taken in this squad");
  });

  it("keep the captain on their own roster", () => {
    expect(fns).toContain("The captain stays on their own roster");
  });

  it("write the whole team sheet rather than a diff", () => {
    expect(fns).toContain("export const setFixtureSquad");
    expect(fns).toContain(".delete()");
    expect(fns).toContain("Everyone named has to be on the team roster first.");
  });

  it("only the organizer may reopen a locked squad", () => {
    expect(fns).toContain("export const reopenFixtureSquad");
    expect(fns).toContain("Only the organizer can reopen a locked squad.");
  });

  it("search projects only the profile columns the authenticated role is granted", () => {
    expect(fns).toContain('.select("id, display_name, username, avatar_url")');
    expect(fns).toContain("likeContains");
  });
});

describe("the surfaces exist and are reachable", () => {
  const routeTree = read("src/routeTree.gen.ts");

  it("Team HQ is a real route", () => {
    expect(routeTree).toContain("'/leagues/$leagueId/team/$teamId'");
  });

  it("a captain reaches it from the league's Teams tab", () => {
    const page = read("src/routes/leagues.$leagueId.tsx");
    expect(page).toContain("t.captain_user_id === uid");
    expect(page).toContain("Team HQ");
  });

  it("the organizer reaches every squad from the console", () => {
    const console_ = read("src/routes/leagues.$leagueId.console.tsx");
    expect(console_).toContain('to="/leagues/$leagueId/team/$teamId"');
  });

  it("the sheet cannot be edited once locked", () => {
    const sheet = read("src/components/leagues/MatchdaySquadSheet.tsx");
    expect(sheet).toContain("const canEdit = (squad.data?.canManage ?? false) && !lock.locked;");
    expect(sheet).toContain("if (!canEdit) return;");
  });

  it("the chip stops counting down once there is nothing left to count", () => {
    const chip = read("src/components/leagues/SquadLockChip.tsx");
    expect(chip).toContain("if (state.locked) return;");
  });
});

describe("matchday check-in reuses the session QR", () => {
  const hq = read("src/routes/leagues_.$leagueId.team.$teamId.tsx");

  it("does not build a second QR system — sessions have had one since 20260512205650", () => {
    const qr = read("supabase/migrations/20260512205650_a21a92f3-40bd-4a58-9e4a-2c7065336fec.sql");
    expect(qr).toContain("CREATE TABLE IF NOT EXISTS public.session_qr_nonces");
    expect(hq).toContain('to="/sessions/$sessionId/qr"');
  });

  it("reads the session link a fixture already carries", () => {
    expect(hq).toContain("session_id: string | null;");
    expect(hq).toContain("scheduled_at, session_id,");
  });

  it("says what to do when a fixture has no session yet", () => {
    expect(hq).toContain("the organizer schedules this fixture as a session");
  });
});
