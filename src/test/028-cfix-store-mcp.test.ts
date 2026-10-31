import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  capCount: 0 as number | null,
  capError: null as { message: string } | null,
  campaignInserts: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  resolvedAudienceIds: ["user-1", "user-2"] as string[],
  audienceError: null as Error | null,
  resolveAudienceUserIds: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: vi.fn() },
}));

vi.mock("@/lib/campaigns.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/campaigns.functions")>();
  return {
    ...actual,
    resolveAudienceUserIds: state.resolveAudienceUserIds,
  };
});

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => ({ ok: true, userId: "admin-1" })),
  guardError: (guard: unknown) => ({ isError: true, guard }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    code,
    message,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (data: unknown, kind: string) => ({
    isError: false,
    kind,
    structuredContent: data,
  }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      let inserted = false;
      const query: Record<string, any> = {};
      query.select = () => query;
      query.eq = () => query;
      query.in = () => query;
      query.gte = () => query;
      query.maybeSingle = async () => ({
        data: {
          id: "11111111-2222-4333-8444-555555555555",
          title: "Training Shirt",
          slug: "training-shirt",
          price_cents: 8900,
          currency: "MYR",
          status: "published",
          is_active: true,
          catalog_visible: true,
        },
        error: null,
      });
      query.insert = (payload: Record<string, unknown>) => {
        inserted = true;
        if (table === "push_campaigns") state.campaignInserts.push(payload);
        if (table === "store_audit_log") state.auditRows.push(payload);
        return query;
      };
      query.single = async () => ({
        data: {
          id: "22222222-3333-4444-8555-666666666666",
          status: "queued",
          scheduled_at: null,
        },
        error: null,
      });
      query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        const result =
          table === "push_campaigns" && !inserted
            ? { count: state.capCount, error: state.capError }
            : { data: null, error: null };
        return Promise.resolve(result).then(resolve, reject);
      };
      return query;
    },
  }),
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (value: unknown) => JSON.stringify(value),
  issueConfirmToken: () => "test-confirm-token",
  redeemConfirmTokens: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: (guard: unknown) => ({ isError: true, guard }),
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

vi.mock("@/lib/notification-matrix", () => ({
  checkNoPii: () => ({ ok: true }),
}));

import { AudienceSchema } from "@/lib/campaigns.functions";
import broadcastTool from "@/lib/mcp/tools/admin-broadcast-product-launch";
import pillarCopyTool from "@/lib/mcp/tools/admin-generate-pillar-copy";

const PRODUCT_ID = "11111111-2222-4333-8444-555555555555";

beforeEach(() => {
  state.capCount = 0;
  state.capError = null;
  state.campaignInserts = [];
  state.auditRows = [];
  state.resolvedAudienceIds = ["user-1", "user-2"];
  state.audienceError = null;
  state.resolveAudienceUserIds.mockReset().mockImplementation(async () => {
    if (state.audienceError) throw state.audienceError;
    return state.resolvedAudienceIds;
  });
  state.fetchMock.mockReset();
  vi.stubGlobal("fetch", state.fetchMock);
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
});

afterEach(() => vi.unstubAllEnvs());
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("028 product launch broadcast uses only canonical audiences and channels", () => {
  const baseInput = {
    product_id: PRODUCT_ID,
    channels: ["push", "email", "in_app", "whatsapp"],
    target_segment: "tier_pro",
    reason: "Announce a published training shirt",
  };

  it("maps tier_pro to the canonical Pro and Elite audience and reports only push as queued", async () => {
    const preview = await broadcastTool.handler(baseInput, {});
    expect(preview.structuredContent).toMatchObject({
      mode: "preview",
      channels_wired: ["push"],
      channels_not_sent: ["email", "in_app", "whatsapp"],
      recipient_estimates: { estimated_reach: 2 },
    });

    const confirmed = await broadcastTool.handler(
      { ...baseInput, confirm_token: "test-confirm-token" },
      {},
    );
    expect(confirmed.structuredContent).toMatchObject({
      ok: true,
      channels_queued: ["push"],
      channels_not_sent: ["email", "in_app", "whatsapp"],
    });
    expect(state.campaignInserts).toHaveLength(1);
    expect(state.campaignInserts[0].audience).toEqual({
      type: "tiers",
      tiers: ["pro", "elite"],
    });
    expect(AudienceSchema.safeParse(state.campaignInserts[0].audience).success).toBe(true);
    expect(state.resolveAudienceUserIds).toHaveBeenCalledWith({
      type: "tiers",
      tiers: ["pro", "elite"],
    });
    expect(state.fetchMock).not.toHaveBeenCalled();
  });

  it.each(["all_athletes", "club_members"] as const)(
    "rejects unsupported segment %s without reading or queuing a campaign",
    async (target_segment) => {
      const result = await broadcastTool.handler(
        { ...baseInput, target_segment },
        {},
      );
      expect(result).toMatchObject({ isError: true, code: "unsupported_target_segment" });
      expect(state.campaignInserts).toHaveLength(0);
      expect(state.resolveAudienceUserIds).not.toHaveBeenCalled();
    },
  );

  it("maps the Elite segment to the exact canonical Elite membership audience", async () => {
    const result = await broadcastTool.handler(
      { ...baseInput, target_segment: "tier_elite" },
      {},
    );
    expect(result.structuredContent).toMatchObject({
      recipient_estimates: { estimated_reach: 2 },
    });
    expect(state.resolveAudienceUserIds).toHaveBeenCalledWith({
      type: "tiers",
      tiers: ["elite"],
    });
  });

  it.each([
    { capCount: 0, capError: { message: "database unavailable" } },
    { capCount: null, capError: null },
  ])("fails closed when the promo cap cannot be read", async ({ capCount, capError }) => {
    state.capCount = capCount;
    state.capError = capError;
    const result = await broadcastTool.handler(baseInput, {});
    expect(result).toMatchObject({ isError: true, code: "promo_cap_unavailable" });
    expect(state.campaignInserts).toHaveLength(0);
    expect(state.resolveAudienceUserIds).not.toHaveBeenCalled();
  });

  it("fails closed when canonical audience resolution is unavailable", async () => {
    state.audienceError = new Error("database unavailable");
    const result = await broadcastTool.handler(baseInput, {});
    expect(result).toMatchObject({ isError: true, code: "audience_unavailable" });
    expect(state.campaignInserts).toHaveLength(0);
  });

  it("refuses a request that has no implemented channel", async () => {
    const result = await broadcastTool.handler(
      { ...baseInput, channels: ["email"] },
      {},
    );
    expect(result).toMatchObject({ isError: true, code: "no_supported_channels" });
    expect(state.campaignInserts).toHaveLength(0);
  });
});

describe("028 pillar-copy fallback stays neutral and preserves all supplied specs", () => {
  it("uses only neutral fallback text and retains raw specs beyond the old truncation", async () => {
    const specs =
      "Owner notes: graphite color. " +
      "Additional supplied note. ".repeat(34) +
      "Final supplied note.";
    expect(specs.length).toBeGreaterThan(500);

    const result = await pillarCopyTool.handler(
      {
        product_title: "Training Shirt",
        category: "training",
        raw_specs: specs,
      },
      {},
    );
    const payload = result.structuredContent as {
      copy: {
        headline: string;
        short_summary: string;
        bullet_highlights: string[];
        pillar_alignment: Record<string, string>;
        raw_specs_grounding: string;
      };
      requires_owner_approval: boolean;
      persisted: boolean;
    };
    const copyText = [
      payload.copy.headline,
      payload.copy.short_summary,
      ...payload.copy.bullet_highlights,
      ...Object.values(payload.copy.pillar_alignment),
    ].join(" ");

    expect(payload.copy.raw_specs_grounding).toBe(specs);
    expect(payload.copy.headline).toBe("Training Shirt");
    expect(copyText).not.toMatch(
      /pure athletic performance|reinforced seam|verified manufacturer measurements|grueling training sessions|prayer-ready boundaries|uncompromising durability/i,
    );
    expect(payload.requires_owner_approval).toBe(true);
    expect(payload.persisted).toBe(false);
    expect(state.fetchMock).not.toHaveBeenCalled();
  });

  it("retains object-shaped raw specs as readable source material", async () => {
    const specs = { color: "graphite", note: "owner supplied" };
    const result = await pillarCopyTool.handler(
      {
        product_title: "Training Shirt",
        raw_specs: specs,
      },
      {},
    );

    expect(result.structuredContent).toMatchObject({
      raw_specs: specs,
      copy: { raw_specs_grounding: JSON.stringify(specs, null, 2) },
    });
  });
});
