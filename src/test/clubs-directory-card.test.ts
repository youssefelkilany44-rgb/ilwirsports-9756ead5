/**
 * Defects visible in the owner's own screenshot of the Clubs tab.
 *
 * A directory row read:
 *     Kuala Lumpur Swimming Club
 *     [SWIMMING] [NO LEAGUE YET] [NEW CLUB]
 *     002 · 002 MEMBERS · KUALA LUMP…
 *
 * Three separate problems in one line of text:
 *   1. member_count was rendered twice, once bare and once labelled.
 *   2. Counts were zero-padded, so a two-person club read like a record id
 *      and sixty clubs read as "060 LISTED".
 *   3. Every club carried two "you have nothing" chips, which is what made a
 *      directory of new clubs feel like a directory of failures.
 *
 * Plus a latent one: member_count is nullable, and String(null).padStart(3)
 * renders "null" — a club with no count would have shown "null members".
 *
 * The row markup has since moved out of the route into <ClubCard/>, so the
 * tab and the card are read together here: the invariants belong to the
 * rendered row wherever its markup lives, and asserting against only the
 * route would have let all of this silently come back.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROUTE = readFileSync(path.resolve(__dirname, "..", "routes", "_tabs.clubs.tsx"), "utf8");
const CARD = readFileSync(
  path.resolve(__dirname, "..", "components", "clubs", "ClubCard.tsx"),
  "utf8",
);
const SRC = ROUTE + "\n" + CARD;

describe("clubs directory card", () => {
  it("does not zero-pad human counts anywhere on the page", () => {
    expect(SRC).not.toContain('padStart(3, "0")');
  });

  it("renders the member count once per row, not twice", () => {
    const occurrences = SRC.split('t("clubs.count.members"').length - 1;
    // One card component renders every rail, so there is exactly one place the
    // count can come from. Two would mean a row printing it twice again.
    expect(occurrences).toBe(1);
  });

  it("guards the nullable member count", () => {
    // String(null) used to slip through padStart as the text "null".
    expect(SRC).toMatch(/member_count \?\? 0/);
    expect(SRC).not.toMatch(/count: (?:c|club)\.member_count\s*\}/);
  });

  it("does not stamp every club with a NO LEAGUE YET chip", () => {
    // The division chip should render a division when there is one, and
    // nothing when there is not — the absence is not a fact worth a badge.
    expect(SRC).not.toContain('t("clubs.noLeague")');
    expect(SRC).toMatch(/current_division \? \(/);
  });

  it("does not stamp every club with a NEW CLUB chip either", () => {
    // The second half of the same defect: "new club" was the else-branch of
    // the reliability chip, so every club without a score wore one.
    expect(SRC).not.toContain('t("clubs.newClub")');
  });

  it("still shows a reliability figure when the club has earned one", () => {
    expect(SRC).toContain('t("clubs.reliability"');
    expect(SRC).toMatch(/typeof (?:c|club)\.reliability_pct === "number"/);
  });

  it("keeps clearance for the floating action button", () => {
    // Three fixed overlays share the bottom of this screen (Found, Ask,
    // Playbook); the list must not end underneath them.
    expect(ROUTE).toContain("var(--fab-clearance)");
  });
});
