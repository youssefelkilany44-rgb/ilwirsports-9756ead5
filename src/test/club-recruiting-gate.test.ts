/**
 * A club must be able to close its door.
 *
 * `clubs.is_recruiting` has existed since migration 20260510145948 with
 * `NOT NULL DEFAULT true`, and the app reads it everywhere it is *displayed* —
 * the "Recruiting" pill on ClubCard (`club-directory.ts` activity), "· recruiting"
 * on the public club page, and the generated club summary. Nothing read it on
 * the way in and nothing could ever write it, so it was `true` for every club
 * that has ever existed: a badge that carried no information, on a club that
 * could not stop a stranger walking in. `joinClub` inserted `role: "member"`
 * on tap, unconditionally.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const clubs = read("src/lib/clubs.functions.ts");
const clubPage = read("src/routes/clubs.$clubId.tsx");
const manage = read("src/routes/clubs_.$clubId.manage.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the column this rests on", () => {
  it("is_recruiting exists and defaults open", () => {
    const m = read("supabase/migrations/20260510145948_31a38349-356e-46e9-b5cc-d50194f11d98.sql");
    expect(m).toContain("is_recruiting boolean NOT NULL DEFAULT true");
  });

  it("is still what the directory pill is derived from", () => {
    expect(read("src/lib/club-directory.ts")).toContain('if (club.is_recruiting) return "recruiting"');
  });
});

describe("joinClub", () => {
  const body = fnBody(clubs, "joinClub");
  const guard = clubs.slice(clubs.indexOf("export async function assertClubOpenForJoin"), clubs.indexOf("export const joinClub"));

  it("reads is_recruiting before inserting the membership", () => {
    const gate = body.indexOf("await assertClubOpenForJoin");
    const insert = body.indexOf('.insert({ club_id: data.clubId');
    expect(gate).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(insert);
  });

  it("refuses a closed club with a message that says what to do instead", () => {
    expect(guard).toContain("CLUB_NOT_RECRUITING_MESSAGE");
    expect(clubs).toContain("Ask an organiser for an invite");
  });

  it("treats only an explicit false as closed, so legacy nulls stay open", () => {
    expect(guard).toContain("gate.is_recruiting === false");
  });
});

describe("setClubRecruiting", () => {
  const body = fnBody(clubs, "setClubRecruiting");

  it("exists, so the flag is finally writable", () => {
    expect(clubs).toContain("export const setClubRecruiting = createServerFn");
  });

  it("fails closed when RLS denies the update instead of reporting success", () => {
    expect(body).toContain('{ count: "exact" }');
    expect(body).toContain("if (count !== 1)");
  });
});

const clubPrimaryAction = read("src/components/clubs/detail/ClubPrimaryAction.tsx");

describe("the surfaces", () => {
  it("the club page disables Join and says why", () => {
    // isClosed now folds in clubs.join_policy, which supersedes the flag.
    expect(clubPage).toContain(
      'const isClosed = joinPolicy === "closed" || (c as any).is_recruiting === false;',
    );
    expect(clubPrimaryAction).toContain("if (isClosed)");
    expect(clubPrimaryAction).toContain("disabled");
    expect(clubPrimaryAction).toContain("Recruiting closed");
  });

  it("a member can still leave a closed club", () => {
    // The join CTA only renders for non-members; Leave is a separate control,
    // so a closed club never traps the people already in it.
    expect(clubPrimaryAction).toContain("if (isMember)");
    expect(clubPrimaryAction).toContain("Leave");
  });

  it("the manage console controls it through the three-door join policy", () => {
    // setClubRecruiting is still the server-side writer; the console now sets
    // clubs.join_policy, and a trigger keeps is_recruiting in step with it.
    expect(manage).toContain("setClubJoinPolicy");
    expect(manage).toContain("Who can join");
    expect(manage).toContain("The Recruiting pill goes out");
  });
});
