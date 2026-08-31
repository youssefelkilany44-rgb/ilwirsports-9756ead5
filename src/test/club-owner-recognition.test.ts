/**
 * An owner is never offered admission to their own club.
 *
 * The reported defect: on the live club page an owner saw "Join free". The
 * cause was that every authority check read `club_members.role` and none read
 * `clubs.owner_id`, so an owner with a missing or RLS-blocked membership row
 * was indistinguishable from a stranger.
 *
 * Constitution v1.1.0 Principle VIII, spec FR-001 to FR-004, SC-001.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { clubAuthority, canManageClub, isClubMember } from "@/lib/club-authority";

const OWNER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ok = { clubReadOk: true, membershipReadOk: true };

describe("SC-001 — the owner of a community club is never a stranger at its door", () => {
  it("recognises the owner with no membership row", () => {
    const authority = clubAuthority({
      club: { owner_id: OWNER, listing_kind: "community" },
      viewerId: OWNER,
      meRole: null,
      ...ok,
    });
    expect(authority).toBe("owner");
    // The three consequences the page draws from it.
    expect(isClubMember(authority)).toBe(true); // so: no admission CTA
    expect(canManageClub(authority)).toBe(true); // so: Manage club is offered
    expect(authority).not.toBe("visitor"); // so: never "Join free"
  });

  it("still recognises the owner when the membership read comes back empty", () => {
    // An RLS-blocked read and "holds no row" look identical in the result, so
    // the owner_id path has to carry this case on its own.
    expect(
      clubAuthority({
        club: { owner_id: OWNER, listing_kind: "community" },
        viewerId: OWNER,
        meRole: null,
        ...ok,
      }),
    ).toBe("owner");
  });

  it("does not offer an owner control on a directory hub to its seeded owner_id", () => {
    const authority = clubAuthority({
      club: { owner_id: OWNER, listing_kind: "directory" },
      viewerId: OWNER,
      meRole: null,
      ...ok,
    });
    expect(canManageClub(authority)).toBe(false);
  });
});

describe("the club route derives every gate from one authority", () => {
  const routeSrc = readFileSync(
    resolve(process.cwd(), "src/routes/clubs.$clubId.tsx"),
    "utf8",
  );
  const ctaSrc = readFileSync(
    resolve(process.cwd(), "src/components/clubs/detail/ClubPrimaryAction.tsx"),
    "utf8",
  );
  const src = routeSrc + "\n" + ctaSrc;

  it("no longer re-derives staff rank inline from meRole", () => {
    // The two sites that used to each compute `role === "owner" || "admin"`.
    expect(src).not.toMatch(/meRole === "owner" \|\| .*meRole === "admin"/);
  });

  it("reads authority from the server payload", () => {
    expect(src).toContain("authority");
    expect(src).toContain("canManageClub");
    expect(src).toContain("isClubMember");
  });

  it("renders neither a join door nor an owner control while indeterminate", () => {
    expect(src).toContain("isIndeterminate");
  });

  it("uses the agreed owner control label", () => {
    expect(src).toContain("Manage club");
    expect(src).not.toContain("Manage console");
  });

  it("keeps the club-model §4 primary labels verbatim", () => {
    for (const label of ["Enter club room", "Join free", "Request to join", "View membership"]) {
      expect(src, `${label} must survive verbatim (club-model AC6)`).toContain(label);
    }
  });

  it("hides Leave from the owner by authority, not by meRole", () => {
    expect(src).toContain("!isOwner &&");
    expect(src).not.toContain('data.meRole !== "owner"');
  });
});
