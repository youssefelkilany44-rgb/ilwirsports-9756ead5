/**
 * Reads must survive the window where a migration has not been applied yet.
 *
 * ILWIR applies migrations by hand after a deploy, so the code routinely knows
 * about a table the live database does not have. `listClubSocialLinks` and
 * `listClubSponsorBoard` both carried a comment acknowledging that the table
 * "lands in generated types only after migration 20260824160500 is applied" —
 * and then did `if (error) throw`. Migration 20260824160500 is not reflected in
 * the generated types, so on production those two reads were throwing
 * undefined_table rather than returning nothing.
 *
 * To a visitor, a club with no sponsors and a club whose sponsor table has not
 * shipped are the same thing. Reads degrade; writes must still fail loudly.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isMissingRelation } from "@/lib/clubs.functions";
import { isRealReadFailure } from "@/lib/supabase-errors";
import { toSection } from "@/lib/club-sections";

describe("isMissingRelation", () => {
  it("recognises an unshipped table", () => {
    expect(isMissingRelation({ code: "42P01", message: 'relation "x" does not exist' })).toBe(true);
  });

  it("recognises an unshipped column", () => {
    expect(isMissingRelation({ code: "42703", message: 'column "x" does not exist' })).toBe(true);
  });

  it("does not swallow a permission error, which means something else is wrong", () => {
    expect(isMissingRelation({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("does not swallow a constraint violation or an unknown failure", () => {
    expect(isMissingRelation({ code: "23505" })).toBe(false);
    expect(isMissingRelation({ message: "network down" })).toBe(false);
    expect(isMissingRelation(null)).toBe(false);
    expect(isMissingRelation(undefined)).toBe(false);
  });
});

describe("the two reads behind migration 20260824160500 degrade rather than throw", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");

  it("listClubSocialLinks returns an empty list when the table is missing", () => {
    const fn = src.slice(src.indexOf("export const listClubSocialLinks"));
    const body = fn.slice(0, fn.indexOf("export const upsertClubSocialLink"));
    expect(body).toContain("isMissingRelation");
    expect(body).toMatch(/return \{ links: \[\]/);
  });

  it("listClubSponsorBoard returns an empty list when the table is missing", () => {
    const fn = src.slice(src.indexOf("export const listClubSponsorBoard"));
    const body = fn.slice(0, fn.indexOf("export const upsertClubSponsor"));
    expect(body).toContain("isMissingRelation");
    expect(body).toMatch(/return \{ sponsors: \[\]/);
  });

  it("writes still throw — a silently discarded save would be worse than an error", () => {
    const fn = src.slice(src.indexOf("export const upsertClubSocialLink"));
    const body = fn.slice(0, 1500);
    expect(body).not.toContain("isMissingRelation");
  });
});

/**
 * The other half of the same rule. An unshipped migration degrades quietly;
 * a REJECTED read must not. Both used to arrive at the club page as the same
 * empty array, because getClubDetail destructured `{ data }` from nine
 * parallel reads and threw every error away.
 */
describe("a rejected read is not an unshipped one", () => {
  it("does not treat permission denied as a missing relation", () => {
    expect(isMissingRelation({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("classifies permission denied as a real failure", () => {
    expect(isRealReadFailure({ code: "42501" })).toBe(true);
  });

  it("classifies an unshipped column as NOT a failure", () => {
    expect(isRealReadFailure({ code: "42703" })).toBe(false);
  });

  it("classifies no error at all as not a failure", () => {
    expect(isRealReadFailure(null)).toBe(false);
    expect(isRealReadFailure(undefined)).toBe(false);
  });

  it("routes the two through toSection to different states", () => {
    expect(toSection({ data: null, error: { code: "42703" } }).reason).toBe("unshipped");
    expect(toSection({ data: null, error: { code: "42501" } }).reason).toBe("failed");
  });
});

describe("getClubDetail keeps every read's error", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");
  const body = (() => {
    const fn = src.slice(src.indexOf("export const getClubDetail"));
    return fn.slice(0, fn.indexOf("export const postAnnouncement"));
  })();

  it("no longer discards errors by destructuring only `data` from the fan-out", () => {
    // The exact shape of the defect: `{ data: members },` in the Promise.all
    // destructuring. If this comes back, an RLS rejection renders as zero.
    expect(body).not.toMatch(/\{\s*data:\s*members\s*\}/);
    expect(body).not.toMatch(/\{\s*data:\s*announcements\s*\}/);
    expect(body).not.toMatch(/\{\s*data:\s*leagues\s*\}/);
  });

  it("reports a per-section state so the UI can tell empty from broken", () => {
    expect(body).toContain("sections:");
    expect(body).toContain("sectionState(");
    expect(body).toContain("sectionReason(");
  });

  it("decides authority from the owning record, not from the membership row alone", () => {
    expect(body).toContain("clubAuthority(");
    expect(body).toContain("membershipReadOk");
  });

  it("does not report a rejected club read as a club that does not exist", () => {
    expect(body).toContain("clubErr");
  });
});
