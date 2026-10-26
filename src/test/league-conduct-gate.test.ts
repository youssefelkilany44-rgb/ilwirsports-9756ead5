/**
 * Spec 024 T050 (US8, FR-039): regression for the team registration conduct gate. Existing behaviour, pinned.
 * Registration is refused for a stale or missing conduct version, and passes once the current version is accepted.
 * The gate runs on the server, before the registration write. This file changes no product code.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CONDUCT_REQUIRED_CODE,
  conductHashMatches,
  conductRequiredMessage,
  expectedConductHash,
} from "@/lib/league-conduct";

const SEASON_TEXT = "Season rules: respect officials, no abuse, arrive on time.";

describe("registration refuses a stale or missing conduct version (T050)", () => {
  it("refuses a hash of an older version of the text", async () => {
    const stale = await expectedConductHash("An older version of the conduct text.");
    expect(await conductHashMatches(stale, SEASON_TEXT)).toBe(false);
  });

  it("refuses a missing hash", async () => {
    expect(await conductHashMatches(undefined, SEASON_TEXT)).toBe(false);
    expect(await conductHashMatches("", SEASON_TEXT)).toBe(false);
  });

  it("the refusal carries the conduct_required code the player sees", () => {
    expect(CONDUCT_REQUIRED_CODE).toBe("conduct_required");
    expect(conductRequiredMessage()).toMatch(/^conduct_required: /);
  });
});

describe("registration passes after acceptance of the current version (T050)", () => {
  it("accepts the hash of the season's own current text", async () => {
    const current = await expectedConductHash(SEASON_TEXT);
    expect(await conductHashMatches(current, SEASON_TEXT)).toBe(true);
  });

  it("does not accept the default text's hash for a season that wrote its own text", async () => {
    const defaultHash = await expectedConductHash(null);
    expect(await conductHashMatches(defaultHash, SEASON_TEXT)).toBe(false);
  });
});

describe("the server gates before the registration write (T050)", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/leagues.functions.ts"), "utf8");
  const start = src.indexOf("export const registerForLeagueSeason =");
  const after = src.slice(start + 10);
  const body = after.slice(0, after.indexOf("\nexport const ") === -1 ? undefined : after.indexOf("\nexport const "));

  it("checks the supplied hash against the season's own text", () => {
    expect(start).toBeGreaterThan(-1);
    expect(body).toMatch(/conductHashMatches\(data\.conduct_version_hash, season\.code_of_conduct_md\)/);
  });

  it("refuses with conductRequiredMessage() when the check fails", () => {
    expect(body).toMatch(/throw new Error\(conductRequiredMessage\(\)\)/);
  });

  it("performs the check before the acceptance and registration writes", () => {
    const gate = body.indexOf("conductHashMatches(data.conduct_version_hash");
    const accept = body.indexOf('rpc("accept_league_conduct"');
    expect(gate).toBeGreaterThan(-1);
    expect(accept).toBeGreaterThan(gate);
  });
});
