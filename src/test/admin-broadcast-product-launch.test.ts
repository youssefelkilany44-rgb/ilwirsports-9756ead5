// @vitest-environment node
import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { AudienceSchema, resolveAudienceUserIds } from "@/lib/campaigns.functions";
import launchToolModule from "@/lib/mcp/tools/admin-broadcast-product-launch";

const h = vi.hoisted(() => {
  const actorId = "11111111-1111-4111-8111-111111111111";
  const productId = "55555555-5555-4555-8555-555555555555";
  const userPro = "00000000-0000-4000-8000-000000000001";
  const userElite = "00000000-0000-4000-8000-000000000002";
  const userPlus = "00000000-0000-4000-8000-000000000003";
  const userClubA = "00000000-0000-4000-8000-000000000004";
  const userClubB = "00000000-0000-4000-8000-000000000005";
  const state: {
    product: Record<string, unknown> | null;
    productError: { message: string } | null;
    capCount: number | null;
    capError: { message: string } | null;
    profileCount: number | null;
    profileCountError: { message: string } | null;
    clubMembers: Array<{ id: string; user_id: string }>;
    clubMembersError: { message: string } | null;
    clubRanges: Array<{ from: number; to: number }>;
    memberships: Array<{
      id: string;
      user_id: string;
      tier: string;
      status: string;
      period_end: string | null;
    }>;
    membershipError: { message: string } | null;
    campaignWrites: Array<Record<string, unknown>>;
    auditWrites: Array<Record<string, unknown>>;
    auditError: { message: string } | null;
    rpcCalls: Array<{ name: string; args: Record<string, unknown> }>;
    confirmCampaigns: Map<
      string,
      { actorId: string; campaign_id: string; status: string; scheduled_at: string | null }
    >;
    usedNonces: Set<string>;
  } = {
    product: {
      id: productId,
      title: "ILWIR Training Tee",
      slug: "ilwir-training-tee",
      price_cents: 8500,
      currency: "MYR",
      status: "published",
      is_active: true,
      catalog_visible: true,
      archived_at: null,
      draft_of: null,
    },
    productError: null,
    capCount: 0,
    capError: null,
    profileCount: 4,
    profileCountError: null,
    clubMembers: [
      { id: "club-row-a", user_id: userClubA },
      { id: "club-row-b", user_id: userClubB },
      { id: "club-row-c", user_id: userClubA },
    ],
    clubMembersError: null,
    clubRanges: [],
    memberships: [
      { id: "membership-pro", user_id: userPro, tier: "pro", status: "active", period_end: null },
      {
        id: "membership-elite",
        user_id: userElite,
        tier: "elite",
        status: "active",
        period_end: null,
      },
      {
        id: "membership-plus",
        user_id: userPlus,
        tier: "plus",
        status: "active",
        period_end: null,
      },
    ],
    membershipError: null,
    campaignWrites: [],
    auditWrites: [],
    auditError: null,
    rpcCalls: [],
    confirmCampaigns: new Map(),
    usedNonces: new Set<string>(),
  };

  let atomicQueue: Promise<void> = Promise.resolve();
  const rpc = (name: string, args: Record<string, unknown>) => {
    state.rpcCalls.push({ name, args });
    const operation = atomicQueue.then(() => {
      if (name === "admin_reconcile_product_launch_campaign_confirmation") {
        const prior = state.confirmCampaigns.get(String(args.p_confirm_nonce));
        if (!prior) return { data: { found: false }, error: null };
        if (prior.actorId !== String(args.p_actor_id)) {
          return { data: null, error: { message: "PRODUCT_LAUNCH_CONFIRM_TOKEN_USED" } };
        }
        const audit = state.auditWrites.find(
          (row) =>
            (row.after as Record<string, unknown> | undefined)?.campaign_id === prior.campaign_id,
        );
        if (!audit) {
          return {
            data: { found: true, ok: false, code: "campaign_reconciliation_required" },
            error: null,
          };
        }
        const after = audit.after as Record<string, unknown>;
        return {
          data: {
            found: true,
            ok: true,
            campaign_id: prior.campaign_id,
            status: prior.status,
            scheduled_at: prior.scheduled_at,
            channels_queued: after.channels_queued,
            channels_not_queued: after.channels_not_queued,
            target_segment: after.target_segment,
            already_queued: true,
          },
          error: null,
        };
      }
      if (name !== "admin_queue_product_launch_campaign") {
        return { data: null, error: { message: "unexpected RPC" } };
      }
      const nonce = String(args.p_confirm_nonce);
      const actorId = String(args.p_actor_id);
      const previous = state.confirmCampaigns.get(nonce);
      if (previous) {
        if (previous.actorId !== actorId) {
          return { data: null, error: { message: "PRODUCT_LAUNCH_CONFIRM_TOKEN_USED" } };
        }
        return { data: { ok: true, ...previous, already_queued: true }, error: null };
      }
      if (state.capError || state.capCount === null) {
        return { data: null, error: { message: "PROMO_DAILY_CAP_UNAVAILABLE" } };
      }
      if (state.capCount + state.campaignWrites.length >= 1) {
        return { data: null, error: { message: "PROMO_DAILY_CAP_REACHED" } };
      }
      if (
        !state.product ||
        state.product.status !== "published" ||
        state.product.is_active !== true ||
        state.product.catalog_visible !== true ||
        state.product.archived_at ||
        state.product.draft_of
      ) {
        return { data: null, error: { message: "PRODUCT_LAUNCH_PRODUCT_NOT_PUBLISHED" } };
      }
      if (state.auditError) {
        return { data: null, error: { message: "PRODUCT_LAUNCH_AUDIT_WRITE_FAILED" } };
      }

      const queued = {
        ok: true,
        actorId,
        campaign_id: "77777777-7777-4777-8777-777777777777",
        status: args.p_scheduled_at ? "scheduled" : "queued",
        scheduled_at: (args.p_scheduled_at as string | null) ?? null,
        already_queued: false,
      };
      state.campaignWrites.push({
        title: args.p_title,
        body: args.p_body,
        url: args.p_url,
        category: "promos",
        status: queued.status,
        scheduled_at: queued.scheduled_at,
        audience: args.p_audience,
        created_by: actorId,
        is_test: false,
      });
      state.auditWrites.push({
        actor: actorId,
        action: "store.broadcast_product_launch",
        entity: "products",
        entity_id: args.p_product_id,
        after: {
          campaign_id: queued.campaign_id,
          status: queued.status,
          channels_queued: args.p_channels_queued,
          channels_not_queued: args.p_channels_not_queued,
          target_segment: args.p_target_segment,
        },
      });
      state.confirmCampaigns.set(nonce, queued);
      state.usedNonces.add(nonce);
      const { actorId: _actorId, ...result } = queued;
      return { data: result, error: null };
    });
    atomicQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  };

  const makeClient = () => ({
    rpc,
    from(table: string) {
      let page = { from: 0, to: 999 };
      let isHead = false;
      let inserted: Record<string, unknown> | null = null;
      const filters: Array<{
        kind: string;
        column?: string;
        values?: unknown[];
        value?: unknown;
        expression?: string;
      }> = [];
      const query: {
        select: (columns?: string, options?: { head?: boolean; count?: string }) => typeof query;
        eq: (column: string, value: unknown) => typeof query;
        in: (column: string, values: unknown[]) => typeof query;
        gte: (column: string, value: unknown) => typeof query;
        or: (expression: string) => typeof query;
        order: (column: string) => typeof query;
        range: (from: number, to: number) => typeof query;
        maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
        insert: (payload: Record<string, unknown>) => unknown;
        single: () => Promise<{ data: unknown; error: unknown }>;
        then: (
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) => Promise<unknown>;
      } = {
        select: (_columns, options) => {
          isHead = options?.head === true;
          return query;
        },
        eq: (column, value) => {
          filters.push({ kind: "eq", column, value });
          return query;
        },
        in: (column, values) => {
          filters.push({ kind: "in", column, values });
          return query;
        },
        gte: (column, value) => {
          filters.push({ kind: "gte", column, value });
          return query;
        },
        or: (expression) => {
          filters.push({ kind: "or", expression });
          return query;
        },
        order: () => query,
        range: (from, to) => {
          page = { from, to };
          if (table === "club_members") state.clubRanges.push({ from, to });
          return query;
        },
        maybeSingle: async () => ({ data: state.product, error: state.productError }),
        insert: (payload) => {
          if (table === "mcp_confirm_token_uses") {
            const nonce = String(payload.nonce);
            if (state.usedNonces.has(nonce)) return Promise.resolve({ error: { code: "23505" } });
            state.usedNonces.add(nonce);
            return Promise.resolve({ error: null });
          }
          if (table === "store_audit_log") {
            state.auditWrites.push(payload);
            return Promise.resolve({ error: state.auditError });
          }
          if (table === "push_campaigns") {
            inserted = payload;
            state.campaignWrites.push(payload);
            return query;
          }
          return Promise.resolve({ error: null });
        },
        single: async () => ({
          data: {
            id: "77777777-7777-4777-8777-777777777777",
            status: "queued",
            scheduled_at: null,
            ...(inserted ?? {}),
          },
          error: null,
        }),
        then: (resolve, reject) => {
          let result: { data: unknown; error: unknown; count: number | null };
          if (table === "push_campaigns" && isHead) {
            result = { data: null, error: state.capError, count: state.capCount };
          } else if (table === "profiles" && isHead) {
            result = { data: null, error: state.profileCountError, count: state.profileCount };
          } else if (table === "club_members") {
            const rows = state.clubMembers;
            result = {
              data: rows.slice(page.from, page.to + 1),
              error: state.clubMembersError,
              count: rows.length,
            };
          } else if (table === "memberships") {
            const cutoff = filters
              .find((filter) => filter.kind === "or")
              ?.expression?.match(/period_end\.gt\.(.+)$/)?.[1];
            const rows = state.memberships.filter((row) =>
              filters.every((filter) => {
                if (filter.kind === "in")
                  return (filter.values ?? []).includes(
                    row[String(filter.column) as "status" | "tier"],
                  );
                if (filter.kind === "or")
                  return (
                    row.period_end === null ||
                    (!!cutoff && new Date(row.period_end) > new Date(cutoff))
                  );
                return true;
              }),
            );
            result = {
              data: rows.slice(page.from, page.to + 1),
              error: state.membershipError,
              count: rows.length,
            };
          } else {
            result = { data: [], error: null, count: 0 };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  });

  return {
    actorId,
    productId,
    userPro,
    userElite,
    userPlus,
    userClubA,
    userClubB,
    state,
    client: makeClient(),
    requireAdmin: vi.fn(async () => ({ ok: true, userId: actorId })),
  };
});

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: h.client }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: h.requireAdmin,
  supabaseServiceRole: () => h.client,
  guardError: (guard: { code: string; error: string }) => ({
    isError: true,
    structuredContent: { error: guard },
  }),
  errorResult: (message: string, code = "tool_error") => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (payload: unknown) => ({ structuredContent: payload }),
}));

type ToolResult = {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
};
type LaunchTool = {
  handler(input: Record<string, unknown>, context: ToolContext): Promise<ToolResult>;
};
const tool = launchToolModule as unknown as LaunchTool;
const actorContext = {
  isAuthenticated: () => true,
  getUserId: () => h.actorId,
} as unknown as ToolContext;

const baseInput = (target_segment: string, channels: string[] = ["push"]) => ({
  product_id: h.productId,
  target_segment,
  channels,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T02:00:00.000Z"));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-signing-key");
  h.state.product = {
    id: h.productId,
    title: "ILWIR Training Tee",
    slug: "ilwir-training-tee",
    price_cents: 8500,
    currency: "MYR",
    status: "published",
    is_active: true,
    catalog_visible: true,
    archived_at: null,
    draft_of: null,
  };
  h.state.productError = null;
  h.state.capCount = 0;
  h.state.capError = null;
  h.state.profileCount = 4;
  h.state.profileCountError = null;
  h.state.clubMembersError = null;
  h.state.clubRanges = [];
  h.state.membershipError = null;
  h.state.campaignWrites = [];
  h.state.auditWrites = [];
  h.state.auditError = null;
  h.state.rpcCalls = [];
  h.state.confirmCampaigns.clear();
  h.state.usedNonces.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const audienceCases = [
  {
    segment: "all_athletes",
    expectedAudience: { type: "all" },
    expectedUsers: null,
  },
  {
    segment: "club_members",
    expectedAudience: { type: "club_members" },
    expectedUsers: [h.userClubA, h.userClubB],
  },
  {
    segment: "tier_pro",
    expectedAudience: { type: "tiers", tiers: ["pro", "elite"] },
    expectedUsers: [h.userPro, h.userElite],
  },
  {
    segment: "tier_elite",
    expectedAudience: { type: "tiers", tiers: ["elite"] },
    expectedUsers: [h.userElite],
  },
] as const;

describe("admin_broadcast_product_launch audience and push queue contract", () => {
  it.each(audienceCases)(
    "stores a canonical, dispatcher-resolvable audience for $segment",
    async ({ segment, expectedAudience, expectedUsers }) => {
      h.state.clubMembers = [
        { id: "club-row-a", user_id: h.userClubA },
        { id: "club-row-b", user_id: h.userClubB },
        { id: "club-row-c", user_id: h.userClubA },
      ];
      h.state.memberships = [
        {
          id: "membership-pro",
          user_id: h.userPro,
          tier: "pro",
          status: "active",
          period_end: null,
        },
        {
          id: "membership-elite",
          user_id: h.userElite,
          tier: "elite",
          status: "active",
          period_end: null,
        },
        {
          id: "membership-plus",
          user_id: h.userPlus,
          tier: "plus",
          status: "active",
          period_end: null,
        },
      ];

      const input = baseInput(segment);
      const preview = await tool.handler(input, actorContext);
      expect(preview.isError).not.toBe(true);
      const previewData = preview.structuredContent ?? {};
      const confirmToken = previewData.confirm_token;
      expect(typeof confirmToken).toBe("string");

      const confirmed = await tool.handler(
        { ...input, confirm_token: String(confirmToken) },
        actorContext,
      );
      expect(confirmed.isError, JSON.stringify(confirmed.structuredContent)).not.toBe(true);
      expect(h.state.campaignWrites).toHaveLength(1);

      const persistedAudience = h.state.campaignWrites[0].audience;
      const parsed = AudienceSchema.safeParse(persistedAudience);
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.data).toEqual(expectedAudience);
      await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual(expectedUsers);
      expect(confirmed.structuredContent?.channels_queued).toEqual(["push"]);
    },
  );

  it("paginates club-member reads and deduplicates users across pages", async () => {
    const uuid = (value: number) => "00000000-0000-4000-8000-" + String(value).padStart(12, "0");
    h.state.clubMembers = Array.from({ length: 1_000 }, (_, index) => ({
      id: "club-row-" + String(index),
      user_id: uuid(index + 1),
    })).concat([
      { id: "club-row-duplicate", user_id: uuid(1) },
      { id: "club-row-new", user_id: uuid(1_001) },
    ]);

    const parsed = AudienceSchema.parse({ type: "club_members" });
    const resolved = await resolveAudienceUserIds(parsed);
    expect(resolved).toHaveLength(1_001);
    expect(resolved?.filter((userId) => userId === uuid(1))).toHaveLength(1);
    expect(h.state.clubRanges).toEqual([
      { from: 0, to: 999 },
      { from: 1_000, to: 1_999 },
    ]);
  });

  it("fails closed when the canonical club-member audience read fails", async () => {
    h.state.clubMembersError = { message: "club read unavailable" };
    const parsed = AudienceSchema.parse({ type: "club_members" });
    await expect(resolveAudienceUserIds(parsed)).rejects.toThrow(
      "Could not resolve the club-members audience.",
    );
  });

  it("does not issue a preview token when the target audience cannot be resolved", async () => {
    h.state.clubMembersError = { message: "club read unavailable" };
    const result = await tool.handler(baseInput("club_members"), actorContext);
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatchObject({ code: "audience_resolution_failed" });
    expect(h.state.campaignWrites).toHaveLength(0);
    expect(h.state.usedNonces.size).toBe(0);
  });

  it.each(["email", "in_app", "whatsapp"])(
    "returns an actionable error and creates no campaign for unsupported-only %s",
    async (channel) => {
      const result = await tool.handler(baseInput("all_athletes", [channel]), actorContext);
      expect(result.isError).toBe(true);
      expect(result.structuredContent?.error).toMatchObject({ code: "unsupported_channels" });
      expect(
        String((result.structuredContent?.error as Record<string, unknown>)?.message),
      ).toContain("push");
      expect(h.state.campaignWrites).toHaveLength(0);
      expect(h.state.usedNonces.size).toBe(0);
    },
  );

  it("queues only push for a mixed channel request and reports the rest as not queued", async () => {
    const input = baseInput("all_athletes", ["push", "email", "in_app", "whatsapp"]);
    const preview = await tool.handler(input, actorContext);
    expect(preview.isError).not.toBe(true);
    expect(preview.structuredContent?.channels_to_queue).toEqual(["push"]);
    expect(preview.structuredContent?.channels_not_queued).toEqual(["email", "in_app", "whatsapp"]);
    expect(preview.structuredContent).not.toHaveProperty("channels_queued");

    const confirmed = await tool.handler(
      { ...input, confirm_token: String(preview.structuredContent?.confirm_token) },
      actorContext,
    );
    expect(confirmed.isError).not.toBe(true);
    expect(confirmed.structuredContent?.channels_queued).toEqual(["push"]);
    expect(confirmed.structuredContent?.channels_not_queued).toEqual([
      "email",
      "in_app",
      "whatsapp",
    ]);
    expect(h.state.campaignWrites).toHaveLength(1);
  });

  it("rolls back campaign and nonce when the required atomic audit insert fails", async () => {
    h.state.auditError = { message: "audit insert unavailable" };
    const input = baseInput("all_athletes");
    const preview = await tool.handler(input, actorContext);
    const confirmed = await tool.handler(
      { ...input, confirm_token: String(preview.structuredContent?.confirm_token) },
      actorContext,
    );

    expect(confirmed.isError).toBe(true);
    expect(confirmed.structuredContent?.error).toMatchObject({
      code: "audit_write_failed",
      message: expect.stringContaining("No campaign was created"),
    });
    expect(h.state.campaignWrites).toHaveLength(0);
    expect(h.state.auditWrites).toHaveLength(0);
    expect(h.state.usedNonces.size).toBe(0);
  });

  it("rejects changed intent and reconciles an expired exact-token replay without duplication", async () => {
    const input = baseInput("all_athletes", ["push", "email"]);
    const preview = await tool.handler(input, actorContext);
    const token = String(preview.structuredContent?.confirm_token);

    const changed = await tool.handler(
      { ...baseInput("all_athletes", ["push"]), confirm_token: token },
      actorContext,
    );
    expect(changed.isError).toBe(true);
    expect(changed.structuredContent?.error).toMatchObject({ code: "confirm_token_stale" });
    expect(h.state.campaignWrites).toHaveLength(0);
    expect(h.state.usedNonces.size).toBe(0);

    const confirmed = await tool.handler({ ...input, confirm_token: token }, actorContext);
    expect(confirmed.isError).not.toBe(true);
    expect(h.state.campaignWrites).toHaveLength(1);

    vi.advanceTimersByTime(16 * 60 * 1000);
    const replay = await tool.handler({ ...input, confirm_token: token }, actorContext);
    expect(replay.isError).not.toBe(true);
    expect(replay.structuredContent).toMatchObject({
      broadcast_id: "77777777-7777-4777-8777-777777777777",
      already_queued: true,
    });
    expect(h.state.campaignWrites).toHaveLength(1);
  });

  it("serializes concurrent confirmations when both prechecks observe zero promos", async () => {
    h.state.capCount = 0;
    const input = baseInput("all_athletes");
    const previewA = await tool.handler(input, actorContext);
    const previewB = await tool.handler(input, actorContext);
    const [confirmA, confirmB] = await Promise.all([
      tool.handler(
        { ...input, confirm_token: String(previewA.structuredContent?.confirm_token) },
        actorContext,
      ),
      tool.handler(
        { ...input, confirm_token: String(previewB.structuredContent?.confirm_token) },
        actorContext,
      ),
    ]);

    expect(h.state.campaignWrites).toHaveLength(1);
    expect([confirmA, confirmB].filter((result) => result.isError !== true)).toHaveLength(1);
    expect([confirmA, confirmB].filter((result) => result.isError === true)).toHaveLength(1);
    const failed = [confirmA, confirmB].find((result) => result.isError === true);
    expect(failed?.structuredContent?.error).toMatchObject({ code: "promo_daily_cap_reached" });
  });

  it("fails closed when the daily promo cap lookup errors", async () => {
    h.state.capError = { message: "cap read unavailable" };
    h.state.capCount = null;
    const result = await tool.handler(baseInput("all_athletes"), actorContext);
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatchObject({ code: "promo_daily_cap_unavailable" });
    expect(h.state.campaignWrites).toHaveLength(0);
  });

  it("fails closed when the daily promo cap count is unavailable", async () => {
    h.state.capCount = null;
    const result = await tool.handler(baseInput("all_athletes"), actorContext);
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatchObject({ code: "promo_daily_cap_unavailable" });
    expect(h.state.campaignWrites).toHaveLength(0);
  });

  it("fails closed when the atomic confirmation cap check is unavailable", async () => {
    const input = baseInput("all_athletes");
    const preview = await tool.handler(input, actorContext);
    h.state.capError = { message: "cap read unavailable at confirmation" };
    h.state.capCount = null;

    const confirmed = await tool.handler(
      { ...input, confirm_token: String(preview.structuredContent?.confirm_token) },
      actorContext,
    );
    expect(confirmed.isError).toBe(true);
    expect(confirmed.structuredContent?.error).toMatchObject({
      code: "promo_daily_cap_unavailable",
    });
    expect(h.state.campaignWrites).toHaveLength(0);
    expect(h.state.usedNonces.size).toBe(0);
  });

  it("blocks preview when the daily promo cap is already reached", async () => {
    h.state.capCount = 1;
    const result = await tool.handler(baseInput("all_athletes"), actorContext);
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatchObject({ code: "promo_daily_cap_reached" });
    expect(h.state.campaignWrites).toHaveLength(0);
  });

  it("refuses products that are not both published, active, and catalog-visible", async () => {
    const productCases = [
      { status: "draft", is_active: true, catalog_visible: true },
      { status: "published", is_active: false, catalog_visible: true },
      { status: "published", is_active: true, catalog_visible: false },
      { status: "published", is_active: true, catalog_visible: true, draft_of: h.productId },
      {
        status: "published",
        is_active: true,
        catalog_visible: true,
        archived_at: "2026-11-01T00:00:00.000Z",
      },
    ];
    for (const productCase of productCases) {
      h.state.product = {
        id: h.productId,
        title: "ILWIR Training Tee",
        slug: "ilwir-training-tee",
        price_cents: 8500,
        currency: "MYR",
        archived_at: null,
        draft_of: null,
        ...productCase,
      };
      const result = await tool.handler(baseInput("all_athletes"), actorContext);
      expect(result.isError).toBe(true);
      expect(result.structuredContent?.error).toMatchObject({ code: "product_not_published" });
    }
    expect(h.state.campaignWrites).toHaveLength(0);
  });

  it("marks an unavailable audience estimate as null rather than zero", async () => {
    h.state.profileCount = null;
    h.state.profileCountError = { message: "profile count unavailable" };
    const result = await tool.handler(baseInput("all_athletes"), actorContext);
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent?.recipient_estimates).toMatchObject({
      estimated_audience_users: null,
      estimate_unavailable: true,
    });
    expect(h.state.campaignWrites).toHaveLength(0);
  });

  it("uses the actual push dispatcher parser and canonical resolver", () => {
    const source = readFileSync("src/routes/api.public.push-dispatch.ts", "utf8");
    expect(source).toContain("AudienceSchema.safeParse(rawAudience)");
    expect(source).toContain("await resolveAudienceUserIds(audience)");
  });
});
