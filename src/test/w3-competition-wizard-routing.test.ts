/**
 * WORKER B (W3) — wizard publish routing: kind-first create lands the right
 * format. Flex through createLeague wrote format='team' (a ladder born as a
 * team season); flex must go through createFlexLeague.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const ROUTE = readFileSync("src/routes/admin.competitions.new.tsx", "utf8");

describe("wizard publish routing", () => {
  it("imports the flex creator alongside the team/tournament creators", () => {
    expect(ROUTE).toMatch(
      /import \{[^}]*createFlexLeague[^}]*\} from "@\/lib\/flex-leagues\.functions"/,
    );
    expect(ROUTE).toMatch(/import \{[^}]*createLeague[^}]*\} from "@\/lib\/leagues\.functions"/);
  });
  it("flex publish maps flex_mode to the flex format enum", () => {
    expect(ROUTE).toMatch(/draft\.flex_mode === "doubles" \? "flex_doubles" : "flex_singles"/);
  });
  it("flex publish creates the league through createFlexLeague, not createLeague", () => {
    // Bound the slice to the flex branch (up to the team `else`), so the
    // team branch's createLeagueFn cannot leak into this assertion.
    const start = ROUTE.indexOf('} else if (kind === "flex")');
    const end = ROUTE.indexOf("} else {", start);
    const flexBranch = ROUTE.slice(start, end);
    expect(flexBranch).toMatch(/createFlexLeagueFn/);
    expect(flexBranch).not.toMatch(/createLeagueFn/);
  });
  it("club_id is passed only when it is a real uuid (free text never hits the FK)", () => {
    expect(ROUTE).toMatch(/UUID_RE\.test\(clubRaw\) \? clubRaw : null/);
  });
  it("kind-first visibility still comes from the single wizard table", () => {
    expect(ROUTE).toMatch(/fieldsForStep\(kind, step, draft\)|fieldsForStep\(kind/);
    expect(ROUTE).toMatch(/validateStep\(kind, step, draft\)/);
    expect(ROUTE).toMatch(/reviewReady\(kind, draft\)/);
  });
});
