/**
 * Spec 018 Lane L regression — D-255 / D-256 / D-236 / D-235 / D-259.
 *
 * Source-assertion tests for the parts that live in SQL and server functions
 * (the codebase's established style for league surfaces), plus one functional
 * test for the shared flex-result authority's idempotency.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { finalizeFlexMatchResult } from "@/lib/flex-leagues.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const rosterFns = read("src/lib/league-roster.functions.ts");
const consoleRoute = read("src/routes/leagues.$leagueId.console.tsx");
const staffFns = read("src/lib/staff-surfaces.functions.ts");
const flexFns = read("src/lib/flex-leagues.functions.ts");
const migration = read("supabase/migrations/20261008230000_d256_league_grants.sql");

// ─── T020 / D-255 — Team HQ profiles without a PostgREST embed ───────────────
describe("T020 D-255: Team HQ roster fetches profiles without a PostgREST embed", () => {
  const start = rosterFns.indexOf("export const listTeamRoster =");
  const end = rosterFns.indexOf("export const addRosterPlayer =");
  const listTeamRoster = rosterFns.slice(start, end);

  it("does NOT embed profiles from league_team_players (the FK points at auth.users)", () => {
    // The roster select carries no profiles embed (the explanatory comment above
    // the code may still name the old shape; the query must not use it).
    expect(listTeamRoster).toContain('.select("id, user_id, shirt_number, position, created_at")');
    expect(listTeamRoster).not.toMatch(/\.select\([^)]*profiles:profiles/);
  });

  it("fetches the roster, then the profiles for exactly those user ids", () => {
    expect(listTeamRoster).toContain('.from("profiles")');
    expect(listTeamRoster).toContain('.in("id", rosterUserIds)');
    expect(listTeamRoster).toContain("profileById");
  });

  it("merges the profiles back in code, keyed by user_id", () => {
    expect(listTeamRoster).toContain("profileById.get(r.user_id)");
  });

  it("does not add a foreign key to profiles (auth.users is the real parent)", () => {
    expect(listTeamRoster).not.toContain("REFERENCES public.profiles");
  });

  it("keeps roster MIN and MAX reachable: the depth warning and the add-time cap", () => {
    const board = read("src/components/leagues/RosterBoard.tsx");
    // MIN — the roster-depth warning renders on the page.
    expect(board).toContain("rosterDepthWarning(formatSpec, players.length)");
    // MAX — enforced server-side when a player is added.
    expect(rosterFns).toContain("rosterRule(ctx.sport)");
    expect(rosterFns).toContain("> maxRule.max");
  });
});

// ─── T021 / D-256 — service_role can EXECUTE list_public_league_teams ────────
describe("T021 D-256: migration grants service_role EXECUTE and nothing to anon", () => {
  it("grants EXECUTE on the exact signature to service_role", () => {
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.list_public_league_teams(uuid, uuid[]) TO service_role",
    );
  });

  it("never grants the function to anon", () => {
    expect(migration).not.toMatch(/GRANT[^;]*list_public_league_teams[^;]*\bTO\b[^;]*\banon\b/);
  });

  it("does not re-grant to PUBLIC", () => {
    expect(migration).not.toMatch(/GRANT[^;]*list_public_league_teams[^;]*TO\s+PUBLIC/);
  });

  it("guards the grant so a re-apply is a no-op (idempotent)", () => {
    expect(migration).toContain("to_regprocedure('public.list_public_league_teams(uuid, uuid[])')");
    expect(migration).toContain("IS NOT NULL THEN");
  });

  it("the readiness core that crashed reads through the service-role client", () => {
    const readiness = read("src/lib/season-close-readiness.functions.ts");
    expect(readiness).toContain("supabaseAdmin: sb");
    expect(readiness).toContain("listPublicLeagueTeams(sb,");
  });
});

// ─── T022 / D-236 — staff force-confirm shares the dispute-resolution authority
describe("T022 D-236: staff force-confirm goes through the shared authority", () => {
  const start = staffFns.indexOf("export const forceConfirmFlexMatch =");
  const end = staffFns.indexOf("export const updateStaffLeagueTier =");
  const forceConfirm = staffFns.slice(start, end);

  it("calls the shared authority instead of a bare flex_matches update", () => {
    expect(forceConfirm).toContain("finalizeFlexMatchResult");
    expect(forceConfirm).toContain("finalizeFlexMatchResult(supabaseAdmin");
  });

  it("no longer flips only flex_matches.status", () => {
    expect(forceConfirm).not.toContain('update({ status: "confirmed" as any })');
  });

  it("keeps its audit row (before/after/reason/actor)", () => {
    expect(forceConfirm).toContain('action: "match.force_confirm"');
    expect(forceConfirm).toContain("before,");
    expect(forceConfirm).toContain("after,");
    expect(forceConfirm).toContain("reason:");
    expect(forceConfirm).toContain("actorUserId: userId");
  });

  it("the organizer path shares the same helper — no duplicated logic", () => {
    const orgStart = flexFns.indexOf("export const organizerResolveDispute =");
    const orgEnd = flexFns.indexOf("// 12) autoConfirmStaleFlexResults");
    const organizer = flexFns.slice(orgStart, orgEnd);
    expect(organizer).toContain("finalizeFlexMatchResult(supabase");
    // The raw row update that used to be duplicated is gone from the organizer.
    expect(organizer).not.toContain('status: "confirmed",');
  });

  it("the shared helper applies the result (ratings trigger), the match and the notify", () => {
    const helperStart = flexFns.indexOf("export async function finalizeFlexMatchResult(");
    const helperEnd = flexFns.indexOf("export const acceptFlexMatch =");
    const helper = flexFns.slice(helperStart, helperEnd);
    expect(helper).toContain('.from("flex_match_results")');
    expect(helper).toContain("status: \"confirmed\"");
    expect(helper).toContain('.from("flex_matches")');
    expect(helper).toContain("notifySafe(");
  });

  it("is idempotent — an already-confirmed result is a no-op success", () => {
    const helperStart = flexFns.indexOf("export async function finalizeFlexMatchResult(");
    const helperEnd = flexFns.indexOf("export const acceptFlexMatch =");
    const helper = flexFns.slice(helperStart, helperEnd);
    expect(helper).toContain('result.status === "confirmed" || result.status === "auto_confirmed"');
    expect(helper).toContain("alreadyConfirmed: true");
  });

  it("FUNCTIONAL: confirming an already-confirmed result does not re-apply it", async () => {
    const updates: Array<{ table: string; patch: any }> = [];
    const client: any = {
      from(table: string) {
        const q: any = {
          select: () => q,
          eq: () => q,
          maybeSingle: () =>
            Promise.resolve({
              data:
                table === "flex_matches"
                  ? { id: "m1", season_id: "s1", side_a: { user_id: "a" }, side_b: { user_id: "b" } }
                  : table === "flex_match_results"
                    ? { id: "r1", status: "confirmed", winner_side: "a", sets: [{ a: 6, b: 4 }] }
                    : table === "league_seasons"
                      // W4: finalize refuses a completed season, so the fixture season is open.
                      ? { id: "s1", status: "active" }
                      : null,
              error: null,
            }),
          update: (patch: any) => {
            updates.push({ table, patch });
            return { eq: () => Promise.resolve({ error: null }) };
          },
        };
        return q;
      },
    };
    const res = await finalizeFlexMatchResult(client, {
      matchId: "m1",
      actorUserId: "staff-1",
      notification: { title: "t", body: "b", event: "e", dedupeKey: "k" },
    });
    expect(res).toEqual({ ok: true, alreadyConfirmed: true });
    // Only the match lifecycle row was touched — the result was NOT updated.
    expect(updates.every((u) => u.table === "flex_matches")).toBe(true);
  });
});

// ─── T023 / D-235 + D-259 — console names and the duplicate-team guard ───────
describe("T023 D-235: console disputes resolve flex_players.id → profiles.id", () => {
  it("maps flex_players.id to user_id before fetching profiles", () => {
    expect(consoleRoute).toContain('.from("flex_players").select("id, user_id")');
    expect(consoleRoute).toContain('.from("profiles").select("id, display_name")');
    expect(consoleRoute).toContain("userByPlayer");
  });

  it("keys the profile lookup by the resolved user_id, not the flex player id", () => {
    expect(consoleRoute).toContain(".map((p) => p.user_id)");
    expect(consoleRoute).toContain("nameByUser.get(userByPlayer.get(playerId))");
  });
});

describe("T023 D-259: one player, one team per season", () => {
  const addStart = rosterFns.indexOf("export const addRosterPlayer =");
  const addEnd = rosterFns.indexOf("export const updateRosterPlayer =");
  const add = rosterFns.slice(addStart, addEnd);

  it("server-side check does not rely on the RLS-filtered league_teams embed", () => {
    // The check must not query league_teams through an embed (comments may name
    // the old shape; the query must not use it).
    expect(add).not.toMatch(/\.select\([^)]*league_teams!inner/);
    expect(add).toContain('.from("league_team_players")');
    expect(add).toContain("listPublicLeagueTeams(supabase, { _team_ids: otherTeamIds })");
    expect(add).toContain("already_on_another_team");
  });

  it("migration adds a trigger (never a unique index that could fail on live rows)", () => {
    expect(migration).toContain("CREATE TRIGGER block_league_team_player_cross_season_duplicate");
    expect(migration).toContain("BEFORE INSERT OR UPDATE OF user_id, team_id ON public.league_team_players");
    expect(migration).toContain("player_already_on_another_team");
    expect(migration).not.toMatch(/CREATE\s+UNIQUE\s+INDEX[^;]*league_team_players/i);
  });

  it("the trigger derives season through league_teams (the table has no season_id)", () => {
    expect(migration).toContain("SELECT t.season_id INTO v_season FROM public.league_teams t");
  });

  it("the add path maps the backstop error to the same friendly sentence", () => {
    expect(add).toContain("/player_already_on_another_team/");
  });
});

// ─── T024 / D-260 + D-237 — i18n ─────────────────────────────────────────────
describe("T024 D-260/D-237: league surfaces are localised", () => {
  it("Team HQ, RosterBoard, the console disputes tab and the staff chip use t()", () => {
    const hq = read("src/routes/leagues_.$leagueId.team.$teamId.tsx");
    expect(hq).toContain('useI18n');
    expect(hq).toContain('t("league.hq.eyebrow")');
    const board = read("src/components/leagues/RosterBoard.tsx");
    expect(board).toContain('t("league.roster.title")');
    expect(consoleRoute).toContain('t("league.console.disputes.empty")');
    const chip = read("src/components/staff/StaffFlexMatchChip.tsx");
    expect(chip).toContain('t("league.staff.forceConfirm")');
  });

  it("every key used has all 7 locales in the merged domain dictionaries", async () => {
    // The keys were generated from i18n-keys-l.json, which was merged into
    // DOMAIN_DICTIONARIES and deleted. Assert against the shipped dictionary.
    const { DOMAIN_DICTIONARIES } = await import("@/lib/i18n-domain-resources");
    const locales = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;
    const dict: Record<string, Record<string, string>> = {};
    for (const loc of locales) {
      for (const [k, v] of Object.entries(DOMAIN_DICTIONARIES[loc] as Record<string, string>)) {
        (dict[k] ??= {})[loc] = v;
      }
    }
    const sources = [
      read("src/routes/leagues_.$leagueId.team.$teamId.tsx"),
      read("src/components/leagues/RosterBoard.tsx"),
      consoleRoute,
      read("src/components/staff/StaffFlexMatchChip.tsx"),
    ].join("\n");
    const used = new Set<string>();
    for (const m of sources.matchAll(/t\("(league\.[a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
    expect(used.size).toBeGreaterThan(0);
    for (const key of used) {
      expect(dict[key], `missing key ${key}`).toBeTruthy();
      for (const loc of locales) expect(dict[key][loc]?.trim(), `${key}.${loc}`).toBeTruthy();
    }
  });
});
