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
