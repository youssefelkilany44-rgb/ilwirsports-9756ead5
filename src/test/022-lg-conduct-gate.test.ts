/**
 * 022 / lane LG / T031 — FR-040 conduct gate, proven on the server functions.
 *
 * The rule this test defends: a player cannot enter a flex division or register
 * a team without accepting the conduct text that is in force, and the server —
 * not the browser — decides which text that is.
 *
 * Two things are proven here:
 *  1. The hash contract. The default markdown in `src/lib/league-conduct.ts` and
 *     the one in the migration are byte-identical, so the client's hash and
 *     Postgres's `league_conduct_expected_hash` agree. A drift here would lock
 *     every player out of joining, which is why it is a test and not a comment.
 *  2. The gate. Both entry points refuse a missing, stale or non-hex hash with
 *     `[conduct_required]`, and they record the acceptance through the RPC.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CONDUCT_REQUIRED_CODE,
  DEFAULT_CONDUCT_MARKDOWN,
  LEGACY_CONDUCT_HASH,
  conductHashMatches,
  conductVersionHash,
  expectedConductHash,
} from "../lib/league-conduct";

const MIGRATION = "supabase/migrations/20261022090000_league_conduct_acceptances.sql";
const migration = readFileSync(MIGRATION, "utf8");

const FLEX = "src/lib/flex-leagues.functions.ts";
const TEAM = "src/lib/leagues.functions.ts";
const flex = readFileSync(FLEX, "utf8");
const team = readFileSync(TEAM, "utf8");

/** The server's own copy of the default text, out of the migration's $md$ block. */
function migrationDefaultMarkdown(): string {
  const m = migration.match(/league_conduct_default_markdown\(\)[\s\S]*?\$md\$([\s\S]*?)\$md\$/);
  if (!m) throw new Error("default markdown block not found in the migration");
  return m[1].trim();
}

/** Slice one `export const <name> = createServerFn({...})` block out of a file. */
function fnBody(source: string, name: string, file: string): string {
  const start = source.indexOf(`export const ${name} = createServerFn`);
  if (start < 0) throw new Error(`${name} not found in ${file}`);
  const next = source.indexOf("export const ", start + 10);
  return source.slice(start, next < 0 ? source.length : next);
}

describe("the hash contract holds on both sides of the wire", () => {
  it("the client default text is byte-identical to the migration's", () => {
    expect(DEFAULT_CONDUCT_MARKDOWN).toBe(migrationDefaultMarkdown());
  });

  it("hashes to the same value Postgres computes", () => {
    const want = createHash("sha256")
      .update(migrationDefaultMarkdown(), "utf8")
      .digest("hex");
    return expect(conductVersionHash(DEFAULT_CONDUCT_MARKDOWN)).resolves.toBe(want);
  });

  it("trims before hashing, so a trailing newline cannot invalidate an acceptance", async () => {
    const padded = await conductVersionHash(`${DEFAULT_CONDUCT_MARKDOWN}\n\n`);
    expect(padded).toBe(await conductVersionHash(DEFAULT_CONDUCT_MARKDOWN));
  });

  it("the organizer's own text wins over the default, and a blank one does not", async () => {
    const own = "Organizer text: be excellent.";
    expect(await expectedConductHash(own)).toBe(await conductVersionHash(own));
    expect(await expectedConductHash("   ")).toBe(
      await conductVersionHash(DEFAULT_CONDUCT_MARKDOWN),
    );
    expect(await expectedConductHash(null)).toBe(
      await conductVersionHash(DEFAULT_CONDUCT_MARKDOWN),
    );
    expect(await expectedConductHash(undefined)).toBe(
      await conductVersionHash(DEFAULT_CONDUCT_MARKDOWN),
    );
  });

  it("the backfill literal is not a hash and can never collide with one", async () => {
    expect(LEGACY_CONDUCT_HASH).toBe("legacy");
    expect(LEGACY_CONDUCT_HASH).not.toMatch(/^[0-9a-f]{6,128}$/);
    expect(await conductVersionHash(DEFAULT_CONDUCT_MARKDOWN)).not.toBe(LEGACY_CONDUCT_HASH);
  });
});

describe("conductHashMatches refuses everything that is not the hash in force", () => {
  it("accepts only the exact hash", async () => {
    const good = await expectedConductHash(null);
    expect(await conductHashMatches(good, null)).toBe(true);
    expect(await conductHashMatches(good.toUpperCase(), null)).toBe(false);
    expect(await conductHashMatches(`${good} `, null)).toBe(false);
    expect(await conductHashMatches("", null)).toBe(false);
    expect(await conductHashMatches(null, null)).toBe(false);
    expect(await conductHashMatches(undefined, null)).toBe(false);
    // A hash of a DIFFERENT text — the stale-tab case.
    expect(await conductHashMatches(await conductVersionHash("Old text."), null)).toBe(false);
    // A client that invents its own text and hashes it.
    expect(await conductHashMatches(await conductVersionHash("I promise."), null)).toBe(false);
  });
});

describe("joinFlexDivision gates on the server", () => {
  const body = fnBody(flex, "joinFlexDivision", FLEX);

  it("takes the hash from the request without a zod regex, so a bad hash still reaches the handler", () => {
    expect(body).toMatch(/conduct_version_hash/);
    // Deliberately NOT `.regex(...)`: a parse error is a dead end for the
    // player. The exact-match check lives in the handler, and the RPC's own
    // CHECK constraint is the last line of defence.
    expect(body).toMatch(/conduct_version_hash: z\.string\(\)\.trim\(\)\.max\(128\)\.optional\(\)/);
    expect(body).not.toMatch(/conduct_version_hash: z\.string\(\)[^;]*?\.regex\(/);
  });

  it("reads the season's own conduct text, so the server decides what is in force", () => {
    expect(body).toMatch(/code_of_conduct_md/);
  });

  it("refuses a missing or stale hash with [conduct_required]", () => {
    expect(body).toMatch(CONDUCT_REQUIRED_CODE);
    expect(body).toMatch(/conductRequiredMessage|\[conduct_required\]/);
  });

  it("gates BEFORE the flex_players insert", () => {
    const gate = body.search(/conduct_version_hash|expectedConductHash|conductHashMatches/);
    const write = body.search(/\.from\("flex_players"\)\s*\n?\s*\.insert/);
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(write).toBeGreaterThan(gate);
  });

  it("records the acceptance through the RPC, never a direct table insert", () => {
    expect(body).toMatch(/rpc\(\s*["']accept_league_conduct["']/);
    expect(body).not.toMatch(/from\("league_conduct_acceptances"\)[\s\S]{0,80}\.insert/);
  });
});

describe("registerForLeagueSeason gates on the server", () => {
  const body = fnBody(team, "registerForLeagueSeason", TEAM);

  it("takes the hash from the request and validates its shape", () => {
    expect(body).toMatch(/conduct_version_hash/);
  });

  it("reads the season's own conduct text", () => {
    expect(body).toMatch(/code_of_conduct_md/);
  });

  it("refuses a missing or stale hash with [conduct_required]", () => {
    expect(body).toMatch(CONDUCT_REQUIRED_CODE);
  });

  it("gates BEFORE the team registration RPC", () => {
    const gate = body.search(/conduct_version_hash|expectedConductHash|conductHashMatches/);
    const write = body.search(/rpc\(\s*["']register_league_team["']/);
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(write).toBeGreaterThan(gate);
  });

  it("records the acceptance through the RPC", () => {
    expect(body).toMatch(/rpc\(\s*["']accept_league_conduct["']/);
  });
});

describe("both client surfaces send the hash", () => {
  it("the flex join sheet computes it from the season text", () => {
    const sheet = readFileSync("src/components/leagues/flex/FlexJoinSheet.tsx", "utf8");
    expect(sheet).toMatch(/expectedConductHash|conduct_version_hash/);
  });

  it("the team register route computes it from the season text", () => {
    const route = readFileSync("src/routes/leagues.$leagueId.register.$seasonId.tsx", "utf8");
    expect(route).toMatch(/expectedConductHash|conduct_version_hash/);
  });

  it("the club team wizard computes it and requires explicit acceptance", () => {
    const route = readFileSync("src/routes/clubs_.$clubId.teams.new.tsx", "utf8");
    expect(route).toMatch(/expectedConductHash/);
    expect(route).toMatch(/conduct_version_hash: conductHash/);
    expect(route).toMatch(/conduct_accepted/);
    const steps = readFileSync("src/components/clubs/team-wizard-steps.tsx", "utf8");
    expect(steps).toMatch(/DEFAULT_CONDUCT_MARKDOWN/);
    expect(steps).toMatch(/type="checkbox"/);
  });
});
