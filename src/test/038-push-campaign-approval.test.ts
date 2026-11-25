import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ rpc: vi.fn(), snapshot: null as any, recorded: null as any }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: state.rpc } }));
import {
  runPushCampaignApproval,
  approveExplicitSelfTest,
} from "@/lib/push-campaign-approval.server";
const actor = "00000000-0000-4000-8000-000000000001";
const user = "00000000-0000-4000-8000-000000000002";
const id = "00000000-0000-4000-8000-000000000003";
const registration = "00000000-0000-4000-8000-000000000004";
const clock = new Date("2026-11-25T01:00:00Z");
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(clock);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-push-approval-secret");
  vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "1");
  state.recorded = null;
  state.snapshot = {
    campaign_id: id,
    revision: 1,
    payload: {
      title: "Training update",
      body: "See current products.",
      url: "/store",
      icon_url: null,
      image_url: null,
      audience: { type: "tokens", user_ids: [user] },
      category: "promos",
      deep_link_target: { type: "store", id: null },
      is_test: false,
      created_by: actor,
      scheduled_at: null,
    },
    candidate_recipients: 1,
    eligible_recipients: 1,
    excluded_recipients: 0,
    approved_users: [user],
    policy_enabled: true,
  };
  state.rpc.mockReset().mockImplementation(async (name: string, args: any) => {
    if (name === "omni_preview_push_campaign_approval")
      return { data: structuredClone(state.snapshot), error: null };
    if (name === "omni_get_push_campaign_approval") return { data: state.recorded, error: null };
    if (name === "omni_confirm_push_campaign_approval") {
      state.recorded = {
        campaign_id: id,
        campaign_status: args.p_scheduled_at ? "scheduled" : "queued",
        approved_recipients: args.p_users.length,
        scheduled_at: args.p_scheduled_at,
        approval_fingerprint: args.p_fingerprint,
        confirmed_at: clock.toISOString(),
        replayed: true,
      };
      return { data: { ...state.recorded, replayed: false }, error: null };
    }
    throw new Error("Unexpected authority " + name);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function preview() {
  const result = await runPushCampaignApproval(actor, { id });
  if (result.state !== "preview") throw new Error("fixture preview missing");
  return result;
}
const commits = () =>
  state.rpc.mock.calls.filter((call) => call[0] === "omni_confirm_push_campaign_approval");
describe("signed push campaign approval", () => {
  it("previews exact payload and counts without exposing the private frozen user array or mutating", async () => {
    const result = await preview();
    expect(result.preview).toMatchObject({
      revision: 1,
      eligible_recipients: 1,
      activation: "enabled",
    });
    expect(result).not.toHaveProperty("approved_users");
    expect(result.preview).not.toHaveProperty("approved_users");
    expect(commits()).toHaveLength(0);
  });
  it("binds reviewed content, recipient set and revision before the atomic confirmation RPC", async () => {
    const result = await preview();
    expect(
      await runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).toMatchObject({
      state: "confirmed",
      approved_recipients: 1,
      provider_acceptance: "not_read",
      device_delivery: "not_read",
      replayed: false,
    });
    const args = commits()[0][1];
    expect(args).toMatchObject({
      p_actor: actor,
      p_campaign_id: id,
      p_revision: 1,
      p_payload: state.snapshot.payload,
      p_users: [user],
      p_scheduled_at: null,
    });
    expect(args.p_nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
  it.each(["revision", "title", "audience", "recipients", "schedule", "media"])(
    "rejects changed %s after preview without queueing",
    async (change) => {
      const result = await preview();
      if (change === "revision") state.snapshot.revision = 2;
      if (change === "title") state.snapshot.payload.title = "Changed message";
      if (change === "audience") state.snapshot.payload.audience = { type: "all" };
      if (change === "recipients") state.snapshot.approved_users = [actor];
      if (change === "schedule") state.snapshot.payload.scheduled_at = "2026-11-25T02:00:00Z";
      if (change === "media") state.snapshot.payload.image_url = "https://ilwirsports.app/new.jpg";
      await expect(
        runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
      ).rejects.toThrow();
      expect(commits()).toHaveLength(0);
    },
  );
  it("rejects another actor and another campaign before authority reads", async () => {
    const result = await preview();
    state.rpc.mockClear();
    await expect(
      runPushCampaignApproval(user, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("confirm_token_invalid");
    await expect(
      runPushCampaignApproval(actor, { id: user, confirm_token: result.confirm_token }),
    ).rejects.toThrow("confirm_token_invalid");
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("shows default-off preview and cannot confirm while either gate is off", async () => {
    vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "0");
    const result = await preview();
    expect(result.preview.activation).toBe("disabled");
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("push_approval_activation_disabled");
    vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "1");
    state.snapshot.policy_enabled = false;
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("push_approval_activation_disabled");
    expect(commits()).toHaveLength(0);
  });
  it("reconciles an existing nonce after expiry and deactivation without another mutation", async () => {
    const result = await preview();
    await runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token });
    vi.advanceTimersByTime(16 * 60 * 1000);
    vi.stubEnv("ILWIR_PUSH_RECEIPTS_V2_ENABLED", "0");
    expect(
      await runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).toMatchObject({ state: "confirmed", replayed: true });
    expect(commits()).toHaveLength(1);
  });
  it("rejects a changed requested schedule even when the nonce already committed", async () => {
    const result = await preview();
    await runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token });
    await expect(
      runPushCampaignApproval(actor, {
        id,
        scheduled_at: "2026-11-25T02:00:00Z",
        confirm_token: result.confirm_token,
      }),
    ).rejects.toThrow("confirm_token_stale");
    expect(commits()).toHaveLength(1);
  });
  it("refuses an impossible draft-status approval receipt", async () => {
    const result = await preview();
    await runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token });
    state.recorded.campaign_status = "draft";
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("push_approval_receipt_unavailable");
    expect(commits()).toHaveLength(1);
  });
  it("expired token without a committed receipt cannot create approval", async () => {
    const result = await preview();
    vi.advanceTimersByTime(16 * 60 * 1000);
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("confirm_token_expired");
    expect(commits()).toHaveLength(0);
  });
  it.each([
    { eligible_recipients: 2 },
    { approved_users: [user, user], eligible_recipients: 2, candidate_recipients: 2 },
    { approved_users: [user, actor], eligible_recipients: 2, candidate_recipients: 2 },
    { policy_enabled: "true" },
  ])("rejects inconsistent or malformed authority snapshots", async (patch) => {
    Object.assign(state.snapshot, patch);
    await expect(preview()).rejects.toThrow("push_approval_preview_unavailable");
    expect(commits()).toHaveLength(0);
  });
  it("reports missing deployment and sanitizes transport failures", async () => {
    state.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "internal schema" },
    });
    await expect(preview()).rejects.toThrow("push_approval_not_deployed");
    state.rpc.mockRejectedValueOnce(new Error("private transport detail"));
    await expect(preview()).rejects.toThrow("push_approval_service_unavailable");
  });
  it.each([
    "mcp_product_launch_cap_reached",
    "mcp_product_launch_cap_unavailable",
    "mcp_product_launch_source_changed",
    "mcp_product_launch_source_invalid",
    "mcp_product_launch_draft_immutable",
  ])("preserves the exact product-launch authority rejection %s", async (code) => {
    const result = await preview();
    const original = state.rpc.getMockImplementation()!;
    state.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === "omni_confirm_push_campaign_approval")
        return { data: null, error: { code: "P0001", message: code } };
      return original(name, args);
    });
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow(code);
    expect(commits()).toHaveLength(1);
    expect(state.recorded).toBeNull();
  });
  it("does not expose a private message that merely starts with a known product error", async () => {
    state.rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "P0001",
        message: "mcp_product_launch_source_changed: private database detail",
      },
    });
    await expect(preview()).rejects.toThrow("push_approval_service_unavailable");
    expect(commits()).toHaveLength(0);
  });
  it("rejects a forged or mismatched committed receipt", async () => {
    const result = await preview();
    state.recorded = {
      campaign_id: user,
      campaign_status: "queued",
      approved_recipients: 1,
      scheduled_at: null,
      approval_fingerprint: "a".repeat(64),
      confirmed_at: clock.toISOString(),
      replayed: true,
    };
    await expect(
      runPushCampaignApproval(actor, { id, confirm_token: result.confirm_token }),
    ).rejects.toThrow("push_approval_receipt_unavailable");
  });
  it("uses the same approval transaction for an explicit own-device test and retains registration scope", async () => {
    state.snapshot.payload.is_test = true;
    state.snapshot.payload.audience = {
      type: "tokens",
      user_ids: [actor],
      registration_ids: [registration],
    };
    state.snapshot.approved_users = [actor];
    expect(await approveExplicitSelfTest({ actorId: actor, campaignId: id })).toMatchObject({
      state: "confirmed",
    });
    expect(commits()[0][1].p_payload.audience.registration_ids).toEqual([registration]);
  });
  it("refuses self-test helper on a regular campaign or another account", async () => {
    await expect(approveExplicitSelfTest({ actorId: actor, campaignId: id })).rejects.toThrow(
      "push_test_self_only",
    );
    state.snapshot.payload.is_test = true;
    await expect(approveExplicitSelfTest({ actorId: actor, campaignId: id })).rejects.toThrow(
      "push_test_self_only",
    );
    expect(commits()).toHaveLength(0);
  });
});
