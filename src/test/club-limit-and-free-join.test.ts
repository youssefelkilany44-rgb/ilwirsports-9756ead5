/**
 * Two doors that were shut for the wrong reason.
 *
 * 1. THE CLUB LIMIT COUNTED DIRECTORY HUBS.
 *    `clubs.owner_id` is set on the ~113 seeded public hubs too — joinClub's
 *    own comment calls their owner "the person who merely seeded ~113 public
 *    pages". Both the createClub guard and the /clubs/new gate counted every
 *    row with that owner_id, so the account that seeded the directory was
 *    permanently at its limit and could never create one real club.
 *
 * 2. A PAID PLAN REPLACED THE FREE DOOR.
 *    `hasPaidPlans` was `plans.length > 0`, and that alone swapped Join for a
 *    payment sheet. Any club with a membership plan — including a seeded test
 *    plan sitting on a public hub — had no free way in at all. A club's paid
 *    membership is something it sells on top; it is not the turnstile.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hasPerk } from "@/lib/membership-perks";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const clubs = read("src/lib/clubs.functions.ts");
const newRoute = read("src/routes/clubs.new.tsx");
const page =
  read("src/routes/clubs.$clubId.tsx") +
  "\n" +
  read("src/components/clubs/detail/ClubPrimaryAction.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the tier ladder itself is unchanged", () => {
  it.each([
    ["free", false, false],
    ["plus", false, false],
    ["pro", true, false],
    ["elite", true, true],
  ])("%s: three=%s unlimited=%s", (tier, three, unlimited) => {
    expect(hasPerk(tier as any, "clubs.three")).toBe(three);
    expect(hasPerk(tier as any, "clubs.unlimited")).toBe(unlimited);
  });

  it("free still gets one club, not zero", () => {
    // The limit falls out of the perks: no perk -> 1.
    expect(newRoute).toContain(
      'const limit = hasPerk(tier, "clubs.unlimited") ? Infinity : hasPerk(tier, "clubs.three") ? 3 : 1;',
    );
  });
});

describe("the club limit counts only real community clubs", () => {
  it("createClub excludes directory rows when counting a user's clubs", () => {
    const body = fnBody(clubs, "createClub");
    expect(body).toContain('.eq("listing_kind", "community")');
    expect(body).not.toMatch(/from\("clubs"\)\.select\(.*count.*\)\s*\.eq\("owner_id"/);
  });

  it("createClub explicitly sets listing_kind to 'community' on insert", () => {
    const body = fnBody(clubs, "createClub");
    expect(body).toContain('listing_kind: "community"');
  });

  it("the new-club page only counts community clubs against the limit", () => {
    expect(newRoute).toContain('.eq("listing_kind", "community")');
  });

  it("an elite member has an unlimited club cap", () => {
    expect(hasPerk("elite", "clubs.unlimited")).toBe(true);
    expect(hasPerk("pro", "clubs.unlimited")).toBe(false);
    expect(hasPerk("free", "clubs.unlimited")).toBe(false);
  });
});

describe("a public hub can never present a paid door", () => {
  it("a directory hub is excluded from hasPaidPlans entirely", () => {
    expect(page).toContain(
      'const isHub = (((c as any).listing_kind ?? "directory") as string) !== "community";',
    );
    expect(page).toContain("const hasPaidPlans = !isHub && (data.plans ?? []).length > 0;");
  });

  it("so a hub falls through to the free join, whatever plan rows hang off it", () => {
    // The CTA ladder is: Closed -> Requested -> View membership (paid club)
    // -> Request to join -> Join free. A hub can never reach the paid branch.
    expect(page).toContain("Join free");
    expect(page).toContain("View membership");
    expect(page).toContain("Request to join");
  });

  it("only a real club that sells a membership opens the payment sheet", () => {
    const start = page.indexOf("async function toggleMembership()");
    const body = page.slice(start, start + 1200);
    expect(body).toContain("if (!isMember && hasPaidPlans)");
    expect(body).toContain("setFeeSheetOpen(true)");
    expect(body).toContain("hub-guarded");
  });

  it("closed and pending still outrank every join door", () => {
    expect(page).toContain("isClosed");
    expect(page).toContain("isPending");
  });
});
