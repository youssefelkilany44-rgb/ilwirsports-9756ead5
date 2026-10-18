// 021 T063 / FR-047 — characterization only. Team/tournament roster and captain authority.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const T = read("src/lib/tournaments.functions.ts");

describe("021 T063 team authority", () => {
  it("a team is owned by its captain record, not by a request field", () => {
    expect(T).toContain("captain_id: userId");
  });

  it("club-scoped team creation requires an owner or admin of that club", () => {
    expect(T).toContain('"You must be a club owner or admin');
  });

  it("roster reads are scoped to the team row, not a global list", () => {
    // tournament_teams is keyed by id; the request field team_id is the filter value.
    expect(T).toMatch(/\.from\("tournament_teams"\)/);
    expect(T).toMatch(/\.eq\("id", data\.team_id\)/);
  });
});
