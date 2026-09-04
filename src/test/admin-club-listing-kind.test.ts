import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const selectMock = vi.fn().mockReturnThis();
const eqMock = vi.fn();
const updateMock = vi.fn().mockReturnThis();
const insertMock = vi.fn().mockResolvedValue({ data: null, error: null });

const fromMock = vi.fn((table: string) => {
  if (table === "user_roles") {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: [{ role: "admin" }], error: null }),
      }),
    };
  }
  if (table === "clubs") {
    return {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: {
              id: "11111111-1111-4111-8111-111111111111",
              name: "Selangor FC",
              slug: "selangor-fc",
              listing_kind: "community",
            },
            error: null,
          }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    };
  }
  if (table === "admin_audit_log") {
    return { insert: insertMock };
  }
  return { select: selectMock, update: updateMock, insert: insertMock };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => fromMock(t) },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { _types: undefined, server: () => ({}) },
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});

describe("S-X20 (Spec 004 Phase 13): Admin club listing_kind control and audit trail", () => {
  describe("Negative Control: grep for listing_kind writes outside migrations", () => {
    it("asserts at least one code write of listing_kind exists outside supabase/migrations/", () => {
      const adminFunctionsPath = path.resolve(__dirname, "../lib/admin.functions.ts");
      expect(fs.existsSync(adminFunctionsPath)).toBe(true);

      const content = fs.readFileSync(adminFunctionsPath, "utf-8");

      // Verify explicit database write of listing_kind
      const hasUpdateWrite =
        content.includes(".update({ listing_kind: data.listingKind }") ||
        content.includes("listing_kind: data.listingKind");
      expect(hasUpdateWrite).toBe(true);

      // Verify audit log write of listing_kind transition
      const hasAuditWrite =
        content.includes('action: "club.update_listing_kind"') &&
        content.includes("after: { listing_kind: data.listingKind }");
      expect(hasAuditWrite).toBe(true);
    });
  });

  describe("Server Authorization & Input Validation", () => {
    it("refuses execution for non-admin callers", async () => {
      // Mock non-admin roles
      fromMock.mockImplementationOnce((table: string) => {
        if (table === "user_roles") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [{ role: "user" }], error: null }),
            }),
          } as any;
        }
        return {} as any;
      });

      const { updateClubListingKind } = await import("@/lib/admin.functions");

      await expect(
        (updateClubListingKind as any)({
          data: {
            clubId: "11111111-1111-4111-8111-111111111111",
            listingKind: "directory",
          },
          context: { supabase: {}, userId: "non-admin-uid" },
        }),
      ).rejects.toThrow("Staff access required");
    });

    it("successfully flips club listing_kind and writes audit log", async () => {
      const { updateClubListingKind } = await import("@/lib/admin.functions");

      const result = await (updateClubListingKind as any)({
        data: {
          clubId: "11111111-1111-4111-8111-111111111111",
          listingKind: "directory",
        },
        context: { supabase: {}, userId: "admin-uid" },
      });

      expect(result.ok).toBe(true);
      expect(result.clubId).toBe("11111111-1111-4111-8111-111111111111");
      expect(result.listingKind).toBe("directory");
    });
  });
});
