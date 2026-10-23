import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  roles: ["moderator"] as string[],
  auditInserts: [] as Array<Record<string, unknown>>,
  telemetryInserts: [] as Array<Record<string, unknown>>,
  featureClubMock: vi.fn(),
  suspendClubMock: vi.fn(),
  setListingKindMock: vi.fn(),
  updateListingKindMock: vi.fn(),
}));

vi.mock("@/lib/staff-surfaces.functions", () => ({
  featureStaffClub: (...args: unknown[]) => state.featureClubMock(...args),
  suspendStaffClub: (...args: unknown[]) => state.suspendClubMock(...args),
  setStaffClubListingKind: (...args: unknown[]) => state.setListingKindMock(...args),
}));

vi.mock("@/lib/admin.functions", () => ({
  updateClubListingKind: (...args: unknown[]) => state.updateListingKindMock(...args),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (fn: string, params: { _role?: string }) => {
      if (fn === "has_role") {
        return Promise.resolve({
          data: Boolean(params?._role && state.roles.includes(params._role)),
          error: null,
        });
      }
      throw new Error(`Unexpected rpc: ${fn}`);
    },
    from: (table: string) => {
      if (table === "store_audit_log") {
        return {
          insert: (row: Record<string, unknown>) => {
            state.auditInserts.push(row);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === "mcp_tool_calls") {
        return {
          insert: (row: Record<string, unknown>) => {
            state.telemetryInserts.push(row);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { wrapTool } from "@/lib/mcp/_telemetry";
import staffClubActionTool from "@/lib/mcp/tools/staff-club-action";

const CLUB_ID = "99999999-9999-4999-8999-999999999999";

function makeCtx(authenticated = true, userId = "staff-mod-022") {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? userId : null),
    getToken: () => (authenticated ? "token-022" : null),
  } as any;
}

describe("022 MCP T057 — staff_club_action", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "anon-key-022");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secret-key-022");
    state.roles = ["moderator"];
    state.auditInserts = [];
    state.telemetryInserts = [];
    state.featureClubMock.mockReset();
    state.suspendClubMock.mockReset();
    state.setListingKindMock.mockReset();
    state.updateListingKindMock.mockReset();

    state.featureClubMock.mockResolvedValue({ ok: true, clubId: CLUB_ID, isFeatured: true });
    state.suspendClubMock.mockResolvedValue({ ok: true, clubId: CLUB_ID, isSuspended: true });
    state.setListingKindMock.mockResolvedValue({
      ok: true,
      clubId: CLUB_ID,
      listingKind: "verified_partner",
    });
    state.updateListingKindMock.mockResolvedValue({
      ok: true,
      club: { id: CLUB_ID, listing_kind: "verified_partner" },
    });
  });

  it("enforces >=8 char reason schema and STAFF_ROLES access", () => {
    const reasonSchema = z.object(staffClubActionTool.inputSchema!).shape.reason;
    expect(reasonSchema.safeParse("short").success).toBe(false);
    expect(reasonSchema.safeParse("Promoting partner club for community showcase").success).toBe(true);
  });

  it("denies non-staff users with D9 structured error", async () => {
    state.roles = ["member"];
    const deniedRes: any = await wrapTool(staffClubActionTool as any).handler(
      {
        action: "feature",
        club_id: CLUB_ID,
        featured: true,
        reason: "Non-staff attempting club feature",
      },
      makeCtx(true, "member-1"),
    );
    expect(deniedRes.isError).toBe(true);
    expect(deniedRes.content[0].text).toContain("[forbidden] staff_club_action:");
  });

  it("supports feature, suspend, and listing_kind via preview -> confirm_token and writes audit rows", async () => {
    const wrapped = wrapTool(staffClubActionTool as any);

    // 1. feature preview -> confirm
    const featPreview: any = await wrapped.handler(
      {
        action: "feature",
        club_id: CLUB_ID,
        featured: true,
        reason: "Highlighting verified active futsal club",
      },
      makeCtx(),
    );
    const featToken = JSON.parse(featPreview.content[0].text).confirm_token;
    expect(state.featureClubMock).not.toHaveBeenCalled();

    // Tampered featured flag must fail with confirm_token_stale
    const staleRes: any = await wrapped.handler(
      {
        action: "feature",
        club_id: CLUB_ID,
        featured: false,
        reason: "Highlighting verified active futsal club",
        confirm_token: featToken,
      },
      makeCtx(),
    );
    expect(staleRes.isError).toBe(true);
    expect(staleRes.content[0].text).toContain("[confirm_token_stale] staff_club_action:");

    const featConfirm: any = await wrapped.handler(
      {
        action: "feature",
        club_id: CLUB_ID,
        featured: true,
        reason: "Highlighting verified active futsal club",
        confirm_token: featToken,
      },
      makeCtx(),
    );
    expect(featConfirm.isError).toBeUndefined();
    expect(state.featureClubMock).toHaveBeenCalledWith({
      data: { clubId: CLUB_ID, featured: true },
    });

    // 2. suspend preview -> confirm
    const suspPreview: any = await wrapped.handler(
      {
        action: "suspend",
        club_id: CLUB_ID,
        suspended: true,
        reason: "Repeated no-show host reports under investigation",
      },
      makeCtx(),
    );
    const suspToken = JSON.parse(suspPreview.content[0].text).confirm_token;
    await wrapped.handler(
      {
        action: "suspend",
        club_id: CLUB_ID,
        suspended: true,
        reason: "Repeated no-show host reports under investigation",
        confirm_token: suspToken,
      },
      makeCtx(),
    );
    expect(state.suspendClubMock).toHaveBeenCalledWith({
      data: {
        clubId: CLUB_ID,
        suspended: true,
        reason: "Repeated no-show host reports under investigation",
      },
    });

    // 3. listing_kind preview -> confirm
    const kindPreview: any = await wrapped.handler(
      {
        action: "listing_kind",
        club_id: CLUB_ID,
        listing_kind: "verified_partner",
        reason: "Signed official partner MOU with venue operator",
      },
      makeCtx(),
    );
    const kindToken = JSON.parse(kindPreview.content[0].text).confirm_token;
    await wrapped.handler(
      {
        action: "listing_kind",
        club_id: CLUB_ID,
        listing_kind: "verified_partner",
        reason: "Signed official partner MOU with venue operator",
        confirm_token: kindToken,
      },
      makeCtx(),
    );
    expect(state.setListingKindMock).toHaveBeenCalledWith({
      data: {
        clubId: CLUB_ID,
        listingKind: "verified_partner",
        reason: "Signed official partner MOU with venue operator",
      },
    });

    expect(state.auditInserts.map((r) => r.action)).toEqual([
      "club.feature",
      "club.suspend",
      "club.listing_kind",
    ]);
    expect(state.telemetryInserts.some((r) => r.tool === "staff_club_action")).toBe(true);
  });
});
