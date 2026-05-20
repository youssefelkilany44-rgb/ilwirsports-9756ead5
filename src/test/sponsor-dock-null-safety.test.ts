/**
 * SponsorDock / PartnerWall null-safety regression.
 *
 * The dock is decorative — it must never blank the home page when the server
 * function returns 401/empty/undefined or the marquee is briefly handed an
 * empty array. These source-text assertions lock the defensive code paths in
 * place so refactors can't silently remove them.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dock = readFileSync(
  join(process.cwd(), "src/components/sponsors/SponsorDock.tsx"),
  "utf8",
);
const fn = readFileSync(
  join(process.cwd(), "src/lib/sponsors.functions.ts"),
  "utf8",
);

describe("SponsorDock — never crashes on empty/undefined/error", () => {
  it("guards against undefined/empty sponsors at the dock root", () => {
    expect(dock).toMatch(/!sponsors\s*\|\|\s*sponsors\.length\s*===\s*0/);
    expect(dock).toMatch(/return null/);
  });

  it("swallows server-fn errors inside the query (no Response thrown)", () => {
    expect(dock).toMatch(/try\s*\{[\s\S]*fetchSponsors\(\)[\s\S]*\}\s*catch/);
    expect(dock).toMatch(/return\s*\[\]\s*as\s*SponsorDTO\[\]/);
    expect(dock).toMatch(/retry:\s*false/);
  });

  it("does not require auth on the server function", () => {
    // The dock is public; requireSupabaseAuth would cause SSR 401s.
    expect(fn).not.toMatch(/requireSupabaseAuth/);
  });

  it("server function returns [] on Supabase error instead of throwing", () => {
    expect(fn).toMatch(/if\s*\(error\)/);
    expect(fn).toMatch(/return\s*\[\]/);
  });
});
