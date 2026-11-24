import { beforeEach, describe, expect, it, vi } from "vitest";
import { engagementActionInput } from "@/lib/admin-user-engagement-action-contract";
import { validateCampaignSearch } from "@/lib/campaign-search";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), email: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock("@/lib/email/campaign-compliance.server", () => ({ runCompliantEmailCampaign: mocks.email }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (data: unknown) => data;
    const builder = {
      middleware: () => builder,
      inputValidator: (input: typeof parse) => { parse = input; return builder; },
      handler: (fn: (args: unknown) => unknown) => (args: any) => fn({ ...args, data: parse(args.data) }),
    };
    return builder;
  },
}));
import { runEngagementAction } from "@/lib/admin-user-engagement-actions.server";
import { adminUserAction } from "@/lib/admin-user-engagement.functions";
const actor = "00000000-0000-4000-8000-000000000001";
const target = "00000000-0000-4000-8000-000000000002";
const grant = "00000000-0000-4000-8000-000000000003";
const reward = { status: "available", grant_id: grant, source_product_id: actor, source_claim_id: target, percent: 5, code: "IFR-" + grant.replace(/-/g, "").toUpperCase(), expires_at: "2026-12-01T01:00:00Z", policy_revision: actor, effective_policy_revision: actor, currency: "MYR", amount_cents: 0 };
beforeEach(() => vi.clearAllMocks());

describe("engagement action authority", () => {
  it.each([[], {}, "true", 1, null, false])("rejects non-boolean role response %j before any action", async (data) => {
    const rpc = vi.fn().mockResolvedValue({ data, error: null });
    await expect((adminUserAction as any)({ context: { userId: actor, supabase: { rpc } }, data: { userId: target, channel: "discount" } })).rejects.toThrow("Forbidden");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("allows the explicit super-admin response and fails closed on RPC outage", async () => {
    mocks.rpc.mockResolvedValue({ data: { status: "none", amount_cents: 0 }, error: null });
    const rpc = vi.fn().mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: true, error: null });
    expect(await (adminUserAction as any)({ context: { userId: actor, supabase: { rpc } }, data: { userId: target, channel: "discount" } })).toMatchObject({ state: "reward_receipt", reward: { status: "none" } });
    rpc.mockResolvedValueOnce({ data: true, error: { message: "private failure" } });
    await expect((adminUserAction as any)({ context: { userId: actor, supabase: { rpc } }, data: { userId: target, channel: "discount" } })).rejects.toThrow("Role check failed.");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("refuses missing actor before role lookup", async () => {
    const rpc = vi.fn();
    await expect((adminUserAction as any)({ context: { userId: "", supabase: { rpc } }, data: { userId: target, channel: "push" } })).rejects.toThrow("Forbidden");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reads only the existing account-bound reward RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: reward, error: null });
    expect(await runEngagementAction(actor, { userId: target, channel: "discount" })).toEqual({ state: "reward_receipt", channel: "discount", reward });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("commerce_free_reward_quote_v1", { p_user: target, p_lines: null, p_currency: null });
    expect(mocks.email).not.toHaveBeenCalled();
  });
  it.each([
    { ...reward, code: "VIP-RANDOM" }, { ...reward, effective_policy_revision: null },
    { ...reward, amount_cents: 100 }, { ...reward, percent: 90 }, { status: "none" },
  ])("cannot claim an unverified reward receipt", async (data) => {
    mocks.rpc.mockResolvedValue({ data, error: null });
    expect(await runEngagementAction(actor, { userId: target, channel: "discount" })).toMatchObject({ state: "unavailable" });
  });
  it("reports unavailable authority without creating fallback codes", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "function not deployed" } });
    expect(await runEngagementAction(actor, { userId: target, channel: "discount" })).toEqual({ state: "unavailable", channel: "discount", reason: "reward_authority_unavailable" });
    expect(engagementActionInput.safeParse({ userId: target, channel: "discount", discountPercent: 80 }).success).toBe(false);
  });
  it("uses exact-account email preview and forwards only its explicit confirmation", async () => {
    mocks.email.mockResolvedValueOnce({ mode: "preview", confirm_token: "bound-token", preview: { eligible_recipients: 1 } });
    const input = { userId: target, channel: "email" as const, title: "A useful update", body: "See the current store." };
    expect(await runEngagementAction(actor, input)).toMatchObject({ state: "email_preview", confirm_token: "bound-token" });
    expect(mocks.email).toHaveBeenLastCalledWith({ actorId: actor, title: input.title, body: input.body, url: "/store", audience: { type: "tokens", user_ids: [target] }, locale: "en", confirmToken: null });
    mocks.email.mockResolvedValueOnce({ mode: "confirmed", campaign_id: grant, status: "queued", approved_recipients: 1, scheduled_for: "2026-12-01T01:00:00Z", audit_failed: false });
    expect(await runEngagementAction(actor, { ...input, confirmToken: "bound-token" })).toMatchObject({ state: "email_queued", provider_accepted: 0, inbox_delivered: null });
    expect(mocks.email.mock.calls[1][0].confirmToken).toBe("bound-token");
  });
  it("push is an exact recipient review handoff without queue/provider writes", async () => {
    expect(await runEngagementAction(actor, { userId: target, channel: "push" })).toMatchObject({ state: "review_required", recipient_id: target, audience: { type: "tokens", user_ids: [target] } });
    expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.email).not.toHaveBeenCalled();
  });
});

describe("exact campaign recipient links", () => {
  it("retains a valid exact account and never derives another audience", () => {
    expect(validateCampaignSearch({ recipientId: target })).toEqual({ recipientId: target, productSlug: undefined, productTitle: undefined });
  });
  it.each(["", "all", target + "," + actor, [], null, true])("rejects malformed recipient %j instead of broadcasting", (recipientId) => {
    expect(() => validateCampaignSearch({ recipientId })).toThrow();
  });
  it("preserves supported product links with an exact recipient", () => {
    expect(validateCampaignSearch({ recipientId: target, productSlug: "training-kit", productTitle: "Training kit" })).toEqual({ recipientId: target, productSlug: "training-kit", productTitle: "Training kit" });
  });
});
