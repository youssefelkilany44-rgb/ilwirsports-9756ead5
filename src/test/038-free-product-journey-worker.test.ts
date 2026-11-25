import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/email/marketing-transport.server", () => ({
  marketingTransport: { send: vi.fn() },
}));
vi.mock("@/lib/push-campaign-approval.server", () => ({ runPushCampaignApproval: vi.fn() }));
import {
  processFreeProductJourneyContact,
  runFreeProductJourneyTick,
} from "@/lib/free-product-journey-worker.server";
import {
  freeProductJourneyPolicySchema,
  DEFAULT_FREE_PRODUCT_JOURNEY_STAGES,
} from "@/lib/free-product-journey-contract";

const id = "00000000-0000-4000-8000-000000000001";
const user = "00000000-0000-4000-8000-000000000002";
const actor = "00000000-0000-4000-8000-000000000003";
const token = "00000000-0000-4000-8000-000000000004";
const campaign = "00000000-0000-4000-8000-000000000005";
const payload = {
  title: "Your free product is ready",
  body: "Open your library. Account reward: 10% for an eligible first paid purchase.",
  link: "https://ilwirsports.app/library" as const,
  locale: "en" as const,
};
const emailLease = { state: "ready", campaign_id: id, user_id: user, lease_token: token, payload };
const pushLease = {
  state: "push_ready",
  contact_id: id,
  campaign_id: campaign,
  user_id: user,
  actor_id: actor,
  lease_token: token,
  payload,
};
const preview = () => ({
  state: "preview",
  confirm_token: "signed-capability",
  preview: {
    campaign_id: campaign,
    revision: 1,
    candidate_recipients: 1,
    eligible_recipients: 1,
    excluded_recipients: 0,
    activation: "enabled",
    payload: {
      title: payload.title,
      body: payload.body,
      url: payload.link,
      icon_url: null,
      image_url: null,
      audience: { type: "tokens", user_ids: [user] },
      category: "store",
      deep_link_target: null,
      is_test: false,
      created_by: actor,
      scheduled_at: null,
    },
  },
});
const confirmation = {
  state: "confirmed",
  campaign_id: campaign,
  approved_recipients: 1,
  campaign_status: "queued",
  scheduled_at: null,
};
function deps(claim: unknown = emailLease) {
  return {
    claim: vi.fn().mockResolvedValue(claim),
    email: {
      secret: "fixture-secret-with-at-least-thirty-two-characters",
      verifiedEmail: vi.fn().mockResolvedValue("verified@example.com"),
      begin: vi.fn().mockResolvedValue(true),
      settle: vi.fn().mockResolvedValue(undefined),
      transport: { send: vi.fn().mockResolvedValue({ sent: true, messageId: "provider-receipt" }) },
    },
    approvePush: vi.fn().mockResolvedValueOnce(preview()).mockResolvedValue(confirmation),
    validatePush: vi.fn().mockResolvedValue(true),
    finishPush: vi.fn().mockResolvedValue({
      state: "queued_for_dispatch",
      contact_id: id,
      campaign_id: campaign,
      provider_accepted: null,
      device_delivered: null,
    }),
  };
}
beforeEach(() => vi.clearAllMocks());
describe("durable journey channel worker", () => {
  it("uses one existing email worker with verified address, fresh start and stable idempotency", async () => {
    const d = deps();
    const result = await processFreeProductJourneyContact(id, d);
    expect(result).toEqual({ state: "accepted", provider_accepted: true, inbox_delivered: null });
    expect(d.claim).toHaveBeenCalledTimes(1);
    expect(d.email.begin).toHaveBeenCalledWith(id, token, user, "verified@example.com");
    expect(d.email.transport.send).toHaveBeenCalledTimes(1);
    expect(d.email.transport.send.mock.calls[0][0]).toMatchObject({
      idempotencyKey: `marketing:${id}:${user}`,
      purpose: "marketing",
    });
    expect(d.email.settle).toHaveBeenCalledWith(id, token, user, "accepted", "provider-receipt");
    expect(d.approvePush).not.toHaveBeenCalled();
  });
  it("sends verified reward terms without weakening the existing privacy guard", async () => {
    const d = deps({
      ...emailLease,
      payload: {
        ...payload,
        body: "Open your library.\n\nAccount reward: 10% on an eligible first paid purchase. Reward expiry: 25 Jan 2027, 10:00 MYT. Eligibility and terms are checked at checkout.",
      },
    });
    expect((await processFreeProductJourneyContact(id, d)).state).toBe("accepted");
    expect(d.email.transport.send).toHaveBeenCalledTimes(1);
  });
  it("does not call a provider after the final fence denies consent, cap or cancellation", async () => {
    const d = deps();
    d.email.begin.mockResolvedValue(false);
    expect((await processFreeProductJourneyContact(id, d)).state).toBe("skipped");
    expect(d.email.transport.send).not.toHaveBeenCalled();
    expect(d.email.settle).toHaveBeenCalledWith(id, token, user, "skipped", null);
  });
  it("does not call a provider when address verification is missing", async () => {
    const d = deps();
    d.email.verifiedEmail.mockResolvedValue(null);
    expect((await processFreeProductJourneyContact(id, d)).state).toBe("skipped");
    expect(d.email.begin).not.toHaveBeenCalled();
    expect(d.email.transport.send).not.toHaveBeenCalled();
  });
  it("settles a network-unknown email as ambiguous without channel fallback or resend", async () => {
    const d = deps();
    d.email.transport.send.mockRejectedValue(new Error("provider response lost"));
    expect((await processFreeProductJourneyContact(id, d)).state).toBe("ambiguous");
    expect(d.email.transport.send).toHaveBeenCalledTimes(1);
    expect(d.approvePush).not.toHaveBeenCalled();
    expect(d.email.settle).toHaveBeenCalledWith(id, token, user, "ambiguous", null);
  });
  it("does not turn missing acceptance receipts into successful delivery", async () => {
    const d = deps();
    d.email.transport.send.mockResolvedValue({ sent: true, messageId: "" });
    expect((await processFreeProductJourneyContact(id, d)).state).toBe("ambiguous");
  });
  it("keeps receipt failure unresolved without a second provider attempt", async () => {
    const d = deps();
    d.email.settle.mockRejectedValue(new Error("receipt unavailable"));
    await expect(processFreeProductJourneyContact(id, d)).rejects.toThrow("receipt unavailable");
    expect(d.email.transport.send).toHaveBeenCalledTimes(1);
  });
  it.each(["disabled", "busy", "quiet_hours", "cancelled", "done", "awaiting_push", "ambiguous"])(
    "does no provider work for %s",
    async (state) => {
      const d = deps({ state });
      expect(await processFreeProductJourneyContact(id, d)).toEqual({ state });
      expect(d.email.transport.send).not.toHaveBeenCalled();
      expect(d.approvePush).not.toHaveBeenCalled();
    },
  );
  it("refuses malformed or mismatched claimed contacts", async () => {
    for (const raw of [
      null,
      { state: "invented" },
      { ...emailLease, campaign_id: user },
      { ...pushLease, contact_id: user },
    ]) {
      const d = deps(raw);
      await expect(processFreeProductJourneyContact(id, d)).rejects.toThrow();
      expect(d.email.transport.send).not.toHaveBeenCalled();
      expect(d.approvePush).not.toHaveBeenCalled();
    }
  });
  it("confirms only the exact linked push through existing approval, never a direct sender", async () => {
    const d = deps(pushLease);
    const result = await processFreeProductJourneyContact(id, d);
    expect(result).toEqual({
      state: "queued_for_dispatch",
      contact_id: id,
      campaign_id: campaign,
      provider_accepted: null,
      device_delivered: null,
    });
    expect(d.approvePush.mock.calls).toEqual([
      [actor, { id: campaign, scheduled_at: null }],
      [actor, { id: campaign, scheduled_at: null, confirm_token: "signed-capability" }],
    ]);
    expect(d.validatePush).toHaveBeenCalledWith(id, campaign, token);
    expect(d.validatePush.mock.invocationCallOrder[0]).toBeLessThan(
      d.approvePush.mock.invocationCallOrder[1],
    );
    expect(d.email.transport.send).not.toHaveBeenCalled();
  });
  it.each(["recipient", "actor", "copy", "broadcast", "schedule", "disabled", "count"])(
    "rejects changed push %s before confirmation",
    async (change) => {
      const d = deps(pushLease);
      const original = preview();
      const changedPayload: Record<string, unknown> = { ...original.preview.payload };
      const changedPreview: Record<string, unknown> = {
        ...original.preview,
        payload: changedPayload,
      };
      if (change === "recipient") changedPayload.audience = { type: "tokens", user_ids: [actor] };
      if (change === "actor") changedPayload.created_by = user;
      if (change === "copy") changedPayload.body = "different terms";
      if (change === "broadcast") changedPayload.audience = { type: "all" };
      if (change === "schedule") changedPayload.scheduled_at = "2030-01-01T00:00:00Z";
      if (change === "disabled") changedPreview.activation = "disabled";
      if (change === "count") changedPreview.eligible_recipients = 2;
      d.approvePush.mockReset().mockResolvedValueOnce({ ...original, preview: changedPreview });
      await expect(processFreeProductJourneyContact(id, d)).rejects.toThrow();
      expect(d.approvePush).toHaveBeenCalledTimes(1);
      expect(d.finishPush).not.toHaveBeenCalled();
    },
  );
  it("rechecks standing policy immediately before canonical push confirmation", async () => {
    const d = deps(pushLease);
    d.validatePush.mockResolvedValue(false);
    expect(await processFreeProductJourneyContact(id, d)).toEqual({ state: "approval_blocked" });
    expect(d.approvePush).toHaveBeenCalledTimes(1);
    expect(d.finishPush).not.toHaveBeenCalled();
  });
  it("does not invent a queued receipt when push confirmation/settlement is unavailable", async () => {
    const d = deps(pushLease);
    d.finishPush.mockRejectedValue(new Error("receipt unavailable"));
    await expect(processFreeProductJourneyContact(id, d)).rejects.toThrow("receipt unavailable");
    expect(d.approvePush).toHaveBeenCalledTimes(2);
    const changed = deps(pushLease);
    changed.approvePush
      .mockReset()
      .mockResolvedValueOnce(preview())
      .mockResolvedValueOnce({ ...confirmation, campaign_id: user });
    await expect(processFreeProductJourneyContact(id, changed)).rejects.toThrow(
      "confirmation_unavailable",
    );
    expect(changed.finishPush).not.toHaveBeenCalled();
  });
});
describe("bounded existing-scheduler integration", () => {
  function tick() {
    return {
      enabled: true,
      emailReady: true,
      pushReady: true,
      due: vi.fn().mockResolvedValue({ state: "ready", contacts: [id, user, actor], enrolled: 2 }),
      process: vi.fn().mockResolvedValue({ state: "accepted" }),
    };
  }
  it("does no database/provider work while default-off or credentials unavailable", async () => {
    const d = tick();
    d.enabled = false;
    expect((await runFreeProductJourneyTick(3, d)).state).toBe("disabled");
    expect(d.due).not.toHaveBeenCalled();
    d.enabled = true;
    d.emailReady = false;
    d.pushReady = false;
    expect((await runFreeProductJourneyTick(3, d)).state).toBe("provider_unavailable");
    expect(d.due).not.toHaveBeenCalled();
  });
  it("hard-bounds input and rejects truncated, duplicate or oversized authority receipts", async () => {
    for (const limit of [0, 4, -1, 1.5, NaN])
      await expect(runFreeProductJourneyTick(limit, tick())).rejects.toThrow("limit_invalid");
    for (const contacts of [
      [id, id],
      [id, user, actor, campaign],
      [id, "malformed"],
    ]) {
      const d = tick();
      d.due.mockResolvedValue({ state: "ready", contacts, enrolled: 1 });
      await expect(runFreeProductJourneyTick(3, d)).rejects.toThrow("due_receipt_unavailable");
      expect(d.process).not.toHaveBeenCalled();
    }
    await expect(runFreeProductJourneyTick(1, tick())).rejects.toThrow("due_receipt_unavailable");
  });
  it("processes serially once and reports an unavailable receipt without retry", async () => {
    const d = tick();
    let running = 0;
    let peak = 0;
    d.process.mockImplementation(async (value: string) => {
      running++;
      peak = Math.max(peak, running);
      await Promise.resolve();
      running--;
      if (value === user) throw new Error("unknown");
      return { state: value === actor ? "ambiguous" : "accepted" };
    });
    const result = await runFreeProductJourneyTick(3, d);
    expect(peak).toBe(1);
    expect(d.process.mock.calls.map((c) => c[0])).toEqual([id, user, actor]);
    expect(result).toMatchObject({
      state: "processed",
      processed: 3,
      enrolled: 2,
      results: [
        { id, state: "accepted" },
        { id: user, state: "receipt_unavailable" },
        { id: actor, state: "ambiguous" },
      ],
    });
    expect(d.due).toHaveBeenCalledWith(3, true, true);
  });
  it("validates policy revisions, immutable day range, three-stage budget and supported channels", () => {
    const base = {
      source_product_id: campaign,
      expected_revision: null,
      channel: "email",
      locale: "en",
      stages: DEFAULT_FREE_PRODUCT_JOURNEY_STAGES,
    };
    expect(freeProductJourneyPolicySchema.safeParse(base).success).toBe(true);
    expect(freeProductJourneyPolicySchema.safeParse({ ...base, channel: "push" }).success).toBe(
      true,
    );
    for (const patch of [
      { enabled: true },
      { channel: "whatsapp" },
      { stages: [...base.stages, { day: 20, title: "Extra", body: "Extra" }] },
      { stages: [{ day: 21, title: "Late", body: "Late" }] },
      { stages: [base.stages[1], base.stages[0]] },
      { expected_revision: "unbound" },
    ])
      expect(freeProductJourneyPolicySchema.safeParse({ ...base, ...patch }).success).toBe(false);
  });
});
