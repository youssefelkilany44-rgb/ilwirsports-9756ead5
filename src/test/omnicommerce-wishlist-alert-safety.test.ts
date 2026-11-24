import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rpc: vi.fn(), send: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: h.rpc } }));
vi.mock("@/lib/email/marketing-transport.server", () => ({ marketingTransport: { send: h.send } }));
import {
  drainWishlistAlerts,
  processWishlistAlert,
  type WishlistWorkerDeps,
} from "@/lib/wishlist-alerts.server";
const user = "00000000-0000-4000-8000-000000000001",
  token = "00000000-0000-4000-8000-000000000002";
function deps() {
  const claim = { state: "ready", id: "1", token, user_id: user };
  const started = {
    state: "started",
    id: "1",
    user_id: user,
    email: "test@example.invalid",
    kind: "price_drop",
    payload: {
      title: "<Kit>",
      slug: "kit",
      currency: "MYR",
      variant_label: "M",
      old_price: 1000,
      new_price: 900,
      available: 2,
    },
  };
  return {
    claim: vi.fn(async () => claim as unknown),
    begin: vi.fn(async () => started as unknown),
    retry: vi.fn(async () => ({ state: "retry_wait" }) as unknown),
    settle: vi.fn<WishlistWorkerDeps["settle"]>(async (_id, _token, outcome) => ({
      state: "recorded",
      provider_accepted: outcome === "accepted",
      inbox_delivered: null,
    })),
    secret: "x".repeat(40),
    transport: {
      send: vi.fn<WishlistWorkerDeps["transport"]["send"]>(async () => ({
        sent: true,
        messageId: "fixture-provider",
      })),
    },
  };
}
describe("wishlist durable dispatcher", () => {
  beforeEach(() => {
    h.rpc.mockReset();
    h.send.mockReset();
    vi.stubEnv("ILWIR_OMNI_WISHLIST_ALERTS_ENABLED", "0");
    vi.stubEnv("LOVABLE_API_KEY", "fixture");
    vi.stubEnv("SIGNED_ACTION_SECRET", "x".repeat(40));
  });
  afterEach(() => vi.unstubAllEnvs());
  it("defaults disabled without any database or network call", async () => {
    expect((await drainWishlistAlerts()).state).toBe("disabled");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });
  it("does not report queue outage as an empty success", async () => {
    vi.stubEnv("ILWIR_OMNI_WISHLIST_ALERTS_ENABLED", "1");
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    expect(await drainWishlistAlerts()).toMatchObject({ state: "receipt_unavailable", failed: 1 });
    expect(h.send).not.toHaveBeenCalled();
  });
  it("fresh begin is required before marketing send, with real provider receipt and correct link", async () => {
    const d = deps();
    expect(await processWishlistAlert(d)).toEqual({
      state: "accepted",
      provider_accepted: true,
      inbox_delivered: null,
    });
    expect(d.begin.mock.invocationCallOrder[0]).toBeLessThan(
      d.transport.send.mock.invocationCallOrder[0],
    );
    const m = d.transport.send.mock.calls[0][0];
    expect(m.purpose).toBe("marketing");
    expect(m.html).toContain("&lt;Kit&gt;");
    expect(m.html).toContain("https://ilwirsports.app/product/kit");
    expect(m.text).toContain("MYR 9.00");
    expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(d.settle).toHaveBeenCalledWith("1", token, "accepted", "fixture-provider");
  });
  it.each(["stale", "skipped", "lost"])("does not send when DB begin reports %s", async (state) => {
    const d = deps();
    d.begin.mockResolvedValueOnce({ state });
    expect((await processWishlistAlert(d)).state).toBe(state);
    expect(d.transport.send).not.toHaveBeenCalled();
  });
  it("lost begin response is retried only if DB says it was pre-start", async () => {
    const d = deps();
    d.begin.mockRejectedValueOnce(new Error("lost response"));
    d.retry.mockResolvedValueOnce({ state: "unresolved" });
    expect((await processWishlistAlert(d)).state).toBe("unresolved");
    expect(d.transport.send).not.toHaveBeenCalled();
  });
  it("provider uncertainty is terminal and cannot report success", async () => {
    const d = deps();
    d.transport.send.mockRejectedValueOnce(new Error("lost provider response"));
    expect((await processWishlistAlert(d)).state).toBe("ambiguous");
    expect(d.settle).toHaveBeenCalledWith("1", token, "ambiguous", null);
    expect(d.retry).not.toHaveBeenCalled();
  });
  it("malformed started receipt or mismatched recipient never sends", async () => {
    const d = deps();
    d.begin.mockResolvedValueOnce({
      state: "started",
      id: "2",
      user_id: user,
      email: "test@example.invalid",
      kind: "price_drop",
      payload: {
        title: "Kit",
        slug: "kit",
        currency: "MYR",
        variant_label: "M",
        old_price: 1000,
        new_price: 900,
        available: 2,
      },
    });
    expect((await processWishlistAlert(d)).state).toBe("ambiguous");
    expect(d.transport.send).not.toHaveBeenCalled();
  });
  it("provider suppression is not acceptance", async () => {
    const d = deps();
    d.transport.send.mockResolvedValueOnce({ sent: false, reason: "recipient_suppressed" });
    expect((await processWishlistAlert(d)).state).toBe("suppressed");
    expect(d.settle).toHaveBeenCalledWith("1", token, "suppressed", null);
  });
  it.each([
    null,
    { state: "recorded" },
    { state: "recorded", provider_accepted: false, inbox_delivered: null },
    { state: "recorded", provider_accepted: "true", inbox_delivered: null },
    { state: "recorded", provider_accepted: true },
    { state: "recorded", provider_accepted: true, inbox_delivered: true },
    { state: "recorded", provider_accepted: true, inbox_delivered: false },
    { state: "stale", provider_accepted: true, inbox_delivered: null },
  ])("rejects malformed or contradictory accepted settlement %#", async (receipt) => {
    const d = deps();
    d.settle.mockResolvedValueOnce(receipt);
    await expect(processWishlistAlert(d)).rejects.toThrow("alert_receipt_unavailable");
    expect(d.transport.send).toHaveBeenCalledTimes(1);
    expect(d.retry).not.toHaveBeenCalled();
  });
  it.each(["suppressed", "ambiguous"] as const)(
    "rejects acceptance receipt after %s provider outcome",
    async (outcome) => {
      const d = deps();
      if (outcome === "suppressed")
        d.transport.send.mockResolvedValueOnce({ sent: false, reason: "recipient_suppressed" });
      else d.transport.send.mockRejectedValueOnce(new Error("lost provider response"));
      d.settle.mockResolvedValueOnce({
        state: "recorded",
        provider_accepted: true,
        inbox_delivered: null,
      });
      await expect(processWishlistAlert(d)).rejects.toThrow("alert_receipt_unavailable");
      expect(d.transport.send).toHaveBeenCalledTimes(1);
      expect(d.retry).not.toHaveBeenCalled();
    },
  );
  it("validates settlement even when begin returned a malformed payload", async () => {
    const d = deps();
    d.begin.mockResolvedValueOnce({ state: "started", id: "1" });
    d.settle.mockResolvedValueOnce({
      state: "recorded",
      provider_accepted: true,
      inbox_delivered: null,
    });
    await expect(processWishlistAlert(d)).rejects.toThrow("alert_receipt_unavailable");
    expect(d.transport.send).not.toHaveBeenCalled();
    expect(d.retry).not.toHaveBeenCalled();
  });
  it("settlement error does not become success", async () => {
    const d = deps();
    d.settle.mockRejectedValueOnce(new Error("receipt lost"));
    await expect(processWishlistAlert(d)).rejects.toThrow("receipt lost");
    expect(d.retry).not.toHaveBeenCalled();
  });
});
