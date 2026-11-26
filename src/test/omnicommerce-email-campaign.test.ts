import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/email/marketing-transport.server", () => ({
  marketingTransport: { send: vi.fn() },
}));
import {
  processMarketingCampaignRecipient,
  type CampaignWorkerDeps,
} from "@/lib/email/marketing-campaign-worker.server";
import { normalizeMarketingLink } from "@/lib/email/campaign-link-policy";
const id = "00000000-0000-4000-8000-000000000001",
  uid = "00000000-0000-4000-8000-000000000002",
  token = "00000000-0000-4000-8000-000000000003";
function deps() {
  const lease = {
    state: "ready",
    campaign_id: id,
    user_id: uid,
    lease_token: token,
    payload: { title: "New & improved", body: "<b>Kit launch</b>", link: "/store", locale: "en" },
  };
  const d = {
    claim: vi.fn(async () => lease as unknown),
    verifiedEmail: vi.fn(async () => "example@example.invalid" as string | null),
    begin: vi.fn(async () => true),
    settle: vi.fn(async () => {}),
    transport: {
      send: vi.fn<CampaignWorkerDeps["transport"]["send"]>(async () => ({
        sent: true,
        messageId: "fixture-id",
      })),
    },
    secret: "x".repeat(40),
  };
  return d;
}
describe("approved email campaign worker", () => {
  it("reserves before transport and records provider acceptance only", async () => {
    const d = deps();
    const r = await processMarketingCampaignRecipient(id, d);
    expect(r).toEqual({ state: "accepted", provider_accepted: true, inbox_delivered: null });
    expect(d.begin.mock.invocationCallOrder[0]).toBeLessThan(
      d.transport.send.mock.invocationCallOrder[0],
    );
    const msg = d.transport.send.mock.calls[0][0];
    expect(msg.html).toContain("&lt;b&gt;Kit launch&lt;/b&gt;");
    expect(msg.html).toContain("https://ilwirsports.app/store");
    expect(msg.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(msg.idempotencyKey).toBe("marketing:" + id + ":" + uid);
    expect(d.settle).toHaveBeenCalledWith(id, token, uid, "accepted", "fixture-id");
  });
  it("no verified address or fresh permission means no network send", async () => {
    const d = deps();
    d.verifiedEmail.mockResolvedValueOnce(null);
    expect((await processMarketingCampaignRecipient(id, d)).state).toBe("skipped");
    expect(d.begin).not.toHaveBeenCalled();
    d.begin.mockResolvedValueOnce(false);
    expect((await processMarketingCampaignRecipient(id, d)).state).toBe("skipped");
    expect(d.transport.send).not.toHaveBeenCalled();
  });
  it("ambiguous provider exception is not success or replay", async () => {
    const d = deps();
    d.transport.send.mockRejectedValueOnce(new Error("lost response"));
    expect((await processMarketingCampaignRecipient(id, d)).state).toBe("ambiguous");
    expect(d.settle).toHaveBeenCalledWith(id, token, uid, "ambiguous", null);
  });
  it("provider refusal and missing provider receipt are distinguishable", async () => {
    const d = deps();
    d.transport.send.mockResolvedValueOnce({ sent: false, reason: "recipient_suppressed" });
    expect((await processMarketingCampaignRecipient(id, d)).state).toBe("suppressed");
    d.transport.send.mockResolvedValueOnce({ sent: true, messageId: "" });
    expect((await processMarketingCampaignRecipient(id, d)).state).toBe("ambiguous");
  });
  it("settlement failure is surfaced; busy or disabled cannot send", async () => {
    const d = deps();
    d.settle.mockRejectedValueOnce(new Error("receipt lost"));
    await expect(processMarketingCampaignRecipient(id, d)).rejects.toThrow("receipt lost");
    d.claim.mockResolvedValueOnce({ state: "busy" });
    expect(await processMarketingCampaignRecipient(id, d)).toEqual({ state: "busy" });
    expect(d.transport.send).toHaveBeenCalledTimes(1);
  });
  it("a different campaign claim never sends", async () => {
    const d = deps();
    d.claim.mockResolvedValueOnce({
      state: "ready",
      campaign_id: uid,
      user_id: uid,
      lease_token: token,
      payload: { title: "New", body: "Kit", link: null, locale: "en" },
    });
    await expect(processMarketingCampaignRecipient(id, d)).rejects.toThrow(
      "campaign_claim_mismatch",
    );
    expect(d.transport.send).not.toHaveBeenCalled();
  });
  it("first party CTA only, rejects attribute injection and external origins", () => {
    expect(normalizeMarketingLink("/store?sort=recent")).toBe(
      "https://ilwirsports.app/store?sort=recent",
    );
    for (const u of [
      "//outside.invalid",
      "https://outside.invalid/",
      "https://ilwirsports.app.evil.invalid/",
      "/\\outside.invalid",
      '/store" onclick="alert(1)',
      "javascript:alert(1)",
    ])
      expect(() => normalizeMarketingLink(u)).toThrow();
  });
  it("cron and direct announcement paths exclude email and ambiguous legacy promos", () => {
    for (const f of [
      "src/lib/broadcasts.functions.ts",
      "src/routes/api/public/hooks/broadcast-dispatch.ts",
    ]) {
      const source = readFileSync(f, "utf8").replace(/\s/g, "");
      expect(source).toContain('.neq("campaign_type","marketing_email")');
      expect(source).toContain('.neq("category","promos")');
    }
  });
});
