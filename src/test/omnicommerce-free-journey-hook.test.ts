import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: vi.fn(),
  from: vi.fn(),
  dispatch: vi.fn(),
  journey: vi.fn(),
  wishlist: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/lib/cron-auth.server", () => ({ requireCronAuth: state.auth }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: state.from } }));
vi.mock("@/lib/broadcasts.functions", () => ({ dispatchCampaign: state.dispatch }));
vi.mock("@/lib/free-product-journey-worker.server", () => ({
  drainFreeProductJourneys: state.journey,
}));
vi.mock("@/lib/wishlist-alerts.server", () => ({ drainWishlistAlerts: state.wishlist }));

import { Route } from "@/routes/api/public/hooks/broadcast-dispatch";

type Hook = (input: { request: Request }) => Promise<Response>;
const run = (Route.options as unknown as { server: { handlers: { POST: Hook } } }).server.handlers
  .POST;
const request = () =>
  new Request("https://ilwirsports.app/api/public/hooks/broadcast-dispatch", { method: "POST" });

beforeEach(() => {
  vi.stubEnv("ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED", "0");
  vi.stubEnv("ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED", "0");
  vi.stubEnv("ILWIR_OMNI_WISHLIST_ALERTS_ENABLED", "0");
  state.auth.mockReset().mockResolvedValue(null);
  state.dispatch.mockReset().mockResolvedValue({ sent: 0, skipped: 1, status: "sent" });
  state.journey.mockReset().mockResolvedValue({
    state: "processed",
    enrolled: 1,
    processed: 1,
    results: [{ id: "fixture-contact", state: "queued_for_dispatch" }],
  });
  state.wishlist.mockReset().mockResolvedValue({ state: "idle" });
  state.from.mockReset().mockImplementation(() => {
    const query = {
      select: () => query,
      eq: () => query,
      neq: () => query,
      lte: () => query,
      order: () => query,
      limit: async () => ({ data: [{ id: "fixture-announcement" }], error: null }),
    };
    return query;
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("free-product journey integration with the existing authenticated scheduler", () => {
  it("rejects an unauthenticated tick before every reader and worker", async () => {
    state.auth.mockResolvedValue(Response.json({ error: "unauthorized" }, { status: 401 }));
    vi.stubEnv("ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED", "1");
    expect((await run({ request: request() })).status).toBe(401);
    expect(state.from).not.toHaveBeenCalled();
    expect(state.dispatch).not.toHaveBeenCalled();
    expect(state.journey).not.toHaveBeenCalled();
  });

  it.each(["", "0", "true"])(
    "keeps the journey inactive for flag %s while preserving announcements",
    async (flag) => {
      vi.stubEnv("ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED", flag);
      const response = await run({ request: request() });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        processed: 1,
        freeJourneyResult: { state: "disabled" },
      });
      expect(state.dispatch).toHaveBeenCalledExactlyOnceWith("fixture-announcement");
      expect(state.journey).not.toHaveBeenCalled();
    },
  );

  it("drains at most three contacts and preserves a queue receipt without claiming delivery", async () => {
    vi.stubEnv("ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED", "1");
    const response = await run({ request: request() });
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(state.journey).toHaveBeenCalledExactlyOnceWith(3);
    expect(result.freeJourneyResult).toEqual({
      state: "processed",
      enrolled: 1,
      processed: 1,
      results: [{ id: "fixture-contact", state: "queued_for_dispatch" }],
    });
    expect(result.freeJourneyResult).not.toHaveProperty("delivered");
    expect(result.freeJourneyResult).not.toHaveProperty("provider_accepted");
  });

  it("reports an unavailable journey without retrying it or skipping the independent wishlist drain", async () => {
    vi.stubEnv("ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED", "1");
    vi.stubEnv("ILWIR_OMNI_WISHLIST_ALERTS_ENABLED", "1");
    state.journey.mockRejectedValue(new Error("fixture unknown receipt"));
    const response = await run({ request: request() });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      processed: 1,
      freeJourneyResult: { state: "unavailable" },
      wishlistResult: { state: "idle" },
    });
    expect(state.journey).toHaveBeenCalledTimes(1);
    expect(state.wishlist).toHaveBeenCalledExactlyOnceWith(1);
  });
});
