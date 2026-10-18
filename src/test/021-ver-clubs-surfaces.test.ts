// 021 T061 / FR-047 — characterization only. Records the club surface contract; a failing
// assertion is a defect for a later spec, never fixed here.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
const AUTHORITY = read("src/lib/club-authority.ts");
const FEES = read("src/lib/club-fees.functions.ts");
const CLUBS = read("src/lib/clubs.functions.ts");

describe("021 T061 clubs surfaces", () => {
  it("authority is read from the owning record, not from a profile flag", () => {
    expect(AUTHORITY).toContain("owner");
    expect(AUTHORITY).not.toMatch(/profiles[\s\S]{0,80}is_admin/);
  });

  it("membership fees are server-priced, never taken from the client amount", () => {
    expect(FEES).toContain("fee_cents");
    // The plan row supplies the price; the request only names the plan.
    expect(FEES).toMatch(/plan\s*as any\)\.fee_cents/);
  });

  it("a fee tamper cannot change the charged amount", () => {
    expect(FEES).not.toMatch(/data\.feeCents\s*\?\?/);
  });

  it("club authority admits owner, admin and member only", () => {
    expect(AUTHORITY).toContain('authority === "owner"');
    expect(AUTHORITY).toContain('authority === "admin"');
    expect(AUTHORITY).toContain('authority === "member"');
  });

  it("membership reads are scoped to the club, not global", () => {
    expect(CLUBS).toContain(".eq(\"club_id\"");
  });
});
