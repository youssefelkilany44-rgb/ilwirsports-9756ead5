/**
 * Article authorization contract: the admin superset (admin + super_admin)
 * is the ONE authority for every Article surface â€” CMS server fns, AI draft
 * generation, JSON-LD preview, batch generation, and the hero route's
 * bearer-token handlers.
 *
 * Regression this pins: a literal `role === "admin"` check silently denies
 * super_admin (the highest role in app_role). The source-contract suite fails
 * if that literal reappears in any Article authorization path.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mocks = vi.hoisted(() => ({ userRolesSelect: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => mocks.userRolesSelect(val),
          }),
        };
      }
      return { select: vi.fn() };
    },
  },
}));

import { assertAdmin, hasAdminAuthority } from "@/lib/require-admin.server";

describe("hasAdminAuthority â€” pure admin-superset role predicate", () => {
  it("PROVEN: admin allowed", () => {
    expect(hasAdminAuthority(["admin"])).toBe(true);
  });

  it("PROVEN: super_admin allowed", () => {
    expect(hasAdminAuthority(["super_admin"])).toBe(true);
  });

  it("PROVEN: super_admin allowed alongside other roles", () => {
    expect(hasAdminAuthority(["user", "super_admin"])).toBe(true);
    expect(hasAdminAuthority(["moderator", "admin"])).toBe(true);
  });

  it("NEGATIVE CONTROL: moderator denied", () => {
    expect(hasAdminAuthority(["moderator"])).toBe(false);
  });

  it("NEGATIVE CONTROL: store_manager denied", () => {
    expect(hasAdminAuthority(["store_manager"])).toBe(false);
  });

  it("NEGATIVE CONTROL: tournament_manager denied", () => {
    expect(hasAdminAuthority(["tournament_manager"])).toBe(false);
  });

  it("NEGATIVE CONTROL: ordinary user denied", () => {
    expect(hasAdminAuthority(["user"])).toBe(false);
  });

  it("NEGATIVE CONTROL: anonymous (no roles) denied", () => {
    expect(hasAdminAuthority([])).toBe(false);
  });

  it("NEGATIVE CONTROL: near-miss role names denied (exact match only)", () => {
    const near = ["Admin", "admins", "superadmin", "super_admins", " sub_admin", "admin "];
    for (const role of near) {
      expect(hasAdminAuthority([role]), role).toBe(false);
    }
  });
});

describe("assertAdmin â€” shared server assertion honors the admin superset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PROVEN: admin passes", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: [{ role: "admin" }],
      error: null,
    });
    await expect(assertAdmin("u-admin")).resolves.toBeUndefined();
  });

  it("PROVEN: super_admin passes (regression: literal admin check denied this)", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: [{ role: "super_admin" }],
      error: null,
    });
    await expect(assertAdmin("u-super-admin")).resolves.toBeUndefined();
  });

  it.each(["moderator", "store_manager", "tournament_manager", "user"])(
    "NEGATIVE CONTROL: %s denied",
    async (role) => {
      mocks.userRolesSelect.mockResolvedValueOnce({
        data: [{ role }],
        error: null,
      });
      await expect(assertAdmin(`u-${role}`)).rejects.toThrow("Admin access required");
    },
  );

  it("NEGATIVE CONTROL: anonymous denied", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(assertAdmin("u-anon")).rejects.toThrow("Admin access required");
  });

  it("NEGATIVE CONTROL: staff roles bundled without admin authority denied", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: [{ role: "moderator" }, { role: "store_manager" }, { role: "tournament_manager" }],
      error: null,
    });
    await expect(assertAdmin("u-staff-no-admin")).rejects.toThrow("Admin access required");
  });
});

describe("Article authorization source contract - no literal admin role checks", () => {
  // Built in pieces so this test file can never match its own forbidden string.
  const forbidden = ["role", " === ", '"', "admin", '"'].join("");
  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  // Consumers must NOT carry their own role lookup or a literal role === "admin"
  // check. require-admin.server.ts is the shared module and is intentionally
  // excluded here: it is SUPPOSED to define assertAdmin and may document the
  // literal in a comment. Its wiring is asserted in the dedicated test below.
  const consumerFiles = [
    "src/lib/admin-articles.functions.ts",
    "src/lib/admin-articles-ai.functions.ts",
    "src/lib/admin-articles-preview.functions.ts",
    "src/lib/admin-article-batch.functions.ts",
    "src/routes/api/admin/generate-hero.ts",
  ];

  it.each(consumerFiles)("PROVEN: %s carries no literal role === admin check", (rel) => {
    expect(read(rel)).not.toContain(forbidden);
  });

  it.each(consumerFiles)("PROVEN: %s defines no local role lookup of its own", (rel) => {
    expect(read(rel)).not.toMatch(/function\s+assertAdmin\s*\(/);
  });

  it.each([
    "src/lib/admin-articles.functions.ts",
    "src/lib/admin-articles-ai.functions.ts",
    "src/lib/admin-articles-preview.functions.ts",
    "src/lib/admin-article-batch.functions.ts",
  ])("PROVEN: %s routes through the shared assertAdmin", (rel) => {
    const src = read(rel);
    expect(src).toContain('from "@/lib/require-admin.server"');
    expect(src).toContain("assertAdmin(");
  });

  it("PROVEN: generate-hero routes through the shared hasAdminAuthority predicate", () => {
    const src = read("src/routes/api/admin/generate-hero.ts");
    expect(src).toContain('from "@/lib/require-admin.server"');
    expect(src).toContain("hasAdminAuthority(");
    // Both GET and POST validate the bearer token through the same guard.
    // Newer route uses a shared authorized(request) helper which checks the
    // bearer and staff role once per GET and POST, not the legacy isAdmin(token).
    expect(src.match(/await authorized\(request\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("PROVEN: shared assertAdmin itself is wired to hasAdminAuthority", () => {
    const src = read("src/lib/require-admin.server.ts");
    expect(src).toContain("export function hasAdminAuthority(");
    expect(src).toContain("if (!hasAdminAuthority(roles))");
  });
});
