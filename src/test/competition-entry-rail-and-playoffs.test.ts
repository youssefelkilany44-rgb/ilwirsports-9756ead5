/**
 * Two rules, both learned the hard way.
 *
 * 1. A paid competition offers exactly one rail. The manual `duitnow_receipt`
 *    option asked an entrant to type a receipt reference while the screen
 *    displayed no payment destination — no QR, no account number, nothing to
 *    pay to. Sessions solved this with `payment_qr_url` and a rule enforced at
 *    every write door; seasons and tournaments have no such column, so the rail
 *    is closed until they do. The server rejects it as well as the UI, because
 *    a UI gate is not an authorization boundary.
 *
 * 2. A season that ends must produce a champion. Flex has generated a playoff
 *    tournament since it shipped; a team season simply stopped, with no final
 *    and no way to crown anyone.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MANUAL_RAIL_CLOSED_MESSAGE } from "@/lib/leagues.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("the manual receipt rail is closed on competition entry", () => {
  it("states a reason a payer can act on, not just a refusal", () => {
    expect(MANUAL_RAIL_CLOSED_MESSAGE).toMatch(/card or FPX/i);
    expect(MANUAL_RAIL_CLOSED_MESSAGE).toMatch(/closed/i);
  });

  const doors: [string, string][] = [
    ["src/lib/leagues.functions.ts", "registerForLeagueSeason"],
    ["src/lib/tournament-registrations.functions.ts", "registerForTournament"],
  ];

  it.each(doors)("%s rejects duitnow_receipt server-side", (file) => {
    const src = read(file);
    expect(src).toMatch(/payment_method === "duitnow_receipt"/);
    expect(src).toContain("MANUAL_RAIL_CLOSED_MESSAGE");
  });

  const screens = [
    "src/routes/leagues.$leagueId.register.$seasonId.tsx",
    "src/routes/tournaments.$tournamentId_.register.tsx",
  ];

  it.each(screens)("%s no longer offers the rail or collects a receipt", (file) => {
    const src = read(file);
    expect(src).not.toMatch(/setRail\(/);
    expect(src).not.toMatch(/receiptRef|setReceipt\(/);
    expect(src).not.toMatch(/Receipt reference/);
  });

  it.each(screens)("%s sends hitpay for a paid entry", (file) => {
    const src = read(file);
    expect(src).toMatch(/payment_method: isFree \? "free" : "hitpay"/);
  });
});

describe("team-league season-close isolation", () => {
  const src = read("src/lib/leagues.functions.ts");
  const fn = src.slice(src.indexOf("export const closeLeagueSeason"));
  const engineStart = src.indexOf("export async function runLeagueSeasonClose(");
  const engineEnd = src.indexOf("/* --- getMyLeagueRegistration", engineStart);
  const engine = src.slice(engineStart, engineEnd);

  it("exists and is exported", () => {
    expect(src).toContain("export const closeLeagueSeason");
  });

  it("is organizer-or-admin only", () => {
    expect(fn).toMatch(/organizer_id !== userId/);
    expect(fn).toMatch(/has_role/);
    expect(fn).toMatch(/Forbidden/);
  });

  it("returns the existing playoff instead of forking the season into two finals", () => {
    expect(engine).toMatch(/alreadyClosed: true/);
    expect(engine).toMatch(/\.eq\("league_season_id", data\.season_id\)/);
  });

  it("keeps organizer, administrator, and close-stage authorization", () => {
    expect(fn).toMatch(/organizer_id !== userId/);
    expect(fn).toMatch(/has_role/);
    expect(fn).toMatch(/holdsLeagueStage\(supabase, \(season as any\)\.league_id, "close"\)/);
    expect(fn).toMatch(/Forbidden/);
  });

  it("isolates team-league close before any tournament or season write", () => {
    const pauseAt = engine.indexOf("throwTeamClosePaused();");
    expect(pauseAt).toBeGreaterThan(-1);
    expect(engine.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf(".update(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf("tournament_teams", pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf("tournament_registrations", pauseAt)).toBeGreaterThan(pauseAt);
  });

  it("keeps completed playoff replay read-only", () => {
    expect(engine).toContain("alreadyClosed: true");
    expect(engine).toContain('.eq("league_season_id", data.season_id)');
    expect(engine).toContain('status === "completed"');
  });
  it("has a door — an organizer can actually reach it", () => {
    // A server function with no UI is the same problem as /compete having no
    // tab: the capability exists and nobody can use it.
    const console = read("src/routes/leagues.$leagueId.console.tsx");
    expect(console).toContain("closeLeagueSeason");
    expect(console).toMatch(/Close season/i);
    // Irreversible and public — it must ask first.
    expect(console).toMatch(/window\.confirm/);
  });
});
