/**
 * Phase C — admin "free user list".
 *
 * The owner repeatedly asked to see the free users. /admin/memberships only
 * lists paid tiers (Plus/Pro/Elite rows) and /admin/users had no membership
 * filter, so free users could not be listed. listAdminUsers now accepts
 * `membership: "free" | "paid"`, using the SAME rule as resolveMembershipTiers
 * (an ACTIVE memberships row = paid; everyone else = free), and the Users page
 * exposes it as a "Membership" select. Admin-only (assertAdmin unchanged).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const ADMIN = read("src/lib/admin.functions.ts");
const PAGE = read("src/routes/admin.users.tsx");
const fn = ADMIN.slice(ADMIN.indexOf("export const listAdminUsers"));
const body = fn.slice(0, fn.indexOf("\nexport const ", 10));

describe("Phase C free user list", () => {
  it("server accepts membership free|paid and stays admin-gated", () => {
    expect(body).toContain('membership: z.enum(["free", "paid"]).optional()');
    expect(body).toContain("await assertAdmin(supabase, userId)");
    expect(body.indexOf("assertAdmin")).toBeLessThan(body.indexOf('from("memberships")'));
  });

  it("free = no ACTIVE membership; paid = active membership", () => {
    expect(body).toMatch(/from\("memberships"\)\s*\.select\("user_id"\)\s*\.eq\("status", "active"\)/);
    expect(body).toContain('q = q.not("id", "in"');
    expect(body).toContain('q = q.in("id", paidIds)');
  });

  it("Users page offers the Free users / Paid members filter and resets paging", () => {
    expect(PAGE).toContain('data-testid="admin-users-membership-filter"');
    expect(PAGE).toContain('<option value="free">Free users</option>');
    expect(PAGE).toContain('<option value="paid">Paid members</option>');
    expect(PAGE).toContain("membership: membershipFilter || undefined");
    expect(PAGE).toMatch(/membershipFilter, page\]/);
  });
});
