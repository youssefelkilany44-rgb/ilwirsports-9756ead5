import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * `listClubs` read from `club_members` filtered to the caller — the identical
 * query to `listMyClubs`. Despite its name, its search/sport/region/city
 * filters and its call site in the Clubs tab, it only ever returned clubs the
 * user had ALREADY joined, so no user could discover or join a club.
 *
 * The owner saw 113 clubs only because he created them all and
 * `trg_clubs_after_insert` makes the creator a member. Everyone else opened
 * the Clubs tab to an empty list.
 */
const SRC = readFileSync(join(process.cwd(), "src", "lib", "clubs.functions.ts"), "utf8");

function fnBody(name: string): string {
  const start = SRC.indexOf(`export const ${name} = createServerFn`);
  expect(start).toBeGreaterThan(-1);
  const next = SRC.indexOf("export const ", start + 20);
  return SRC.slice(start, next === -1 ? undefined : next);
}

describe("listClubs is a discovery query, not a membership query", () => {
  it("queries the clubs table directly", () => {
    expect(fnBody("listClubs")).toContain('.from("clubs")');
  });

  it("no longer filters discovery through club_members", () => {
    // The whole defect in one assertion: a browse list must not be scoped to
    // the caller's existing memberships.
    expect(fnBody("listClubs")).not.toContain('.from("club_members")');
  });

  it("is a different query from listMyClubs", () => {
    const mine = fnBody("listMyClubs");
    const browse = fnBody("listClubs");
    expect(mine).toContain('.from("club_members")');
    expect(browse).not.toContain('.from("club_members")');
  });

  it("still restricts browse to public, unsuspended clubs", () => {
    const body = fnBody("listClubs");
    expect(body).toContain('.eq("is_public", true)');
    expect(body).toContain('.eq("suspended", false)');
  });

  it("hides directory (SEO) pages from the joinable list by default", () => {
    const body = fnBody("listClubs");
    expect(body).toContain('kind = data.kind ?? "community"');
    expect(body).toContain('"listing_kind", "community"');
  });

  it("treats a NULL listing_kind as a directory row, not a community club", () => {
    // Rows predating the migration are the 113 seed pages. Defaulting them to
    // community would put every one of them straight back in the tab.
    expect(fnBody("listClubs")).toContain("listing_kind.is.null");
  });

  it("degrades to an unfiltered browse if the column is not there yet", () => {
    // The migration is applied by hand; a deploy can land first. A missing
    // column must not turn the Clubs tab into an error screen.
    const body = fnBody("listClubs");
    expect(body).toContain("42703");
    expect(body).toContain("fallback");
  });

  it("keeps club detail lookups untouched so the SEO pages still serve", () => {
    // Directory pages are the point of those 113 rows — they must keep resolving.
    expect(fnBody("getClubDetail")).toContain('.from("clubs")');
    expect(SRC).toContain("getClubPublicPreview");
  });
});
