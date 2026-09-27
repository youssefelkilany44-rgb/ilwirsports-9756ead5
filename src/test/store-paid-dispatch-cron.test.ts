import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  support: vi.fn(),
  store: vi.fn(),
  from: vi.fn(),
  fcmStatus: vi.fn(),
  cronAuth: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
}));
vi.mock("@/lib/cron-auth.server", () => ({ requireCronAuth: state.cronAuth }));
vi.mock("@/lib/support-delivery.server", () => ({ dispatchSupportDeliveries: state.support }));
vi.mock("@/lib/store-paid-delivery.server", () => ({ dispatchStorePaidDeliveries: state.store }));
vi.mock("@/lib/fcm.server", () => ({
  fcmConfigStatus: state.fcmStatus,
  sendFcmMessage: vi.fn(),
}));
vi.mock("@/lib/campaigns.functions", () => ({
  resolveAudienceUserIds: vi.fn(),
  isTopicAudience: vi.fn(),
  AudienceSchema: { safeParse: vi.fn() },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: state.from },
}));

import { Route } from "@/routes/api.public.push-dispatch";

const dispatch = (Route as unknown as {
  server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } };
}).server.handlers.POST;

beforeEach(() => {
  state.support.mockReset().mockResolvedValue(0);
  state.store.mockReset().mockResolvedValue(0);
  state.cronAuth.mockReset().mockResolvedValue(null);
  state.fcmStatus.mockReset().mockReturnValue({ serviceAccount: true, projectId: true });
  state.from.mockReset().mockImplementation((table: string) => {
    if (table !== "push_campaigns") throw new Error(`unexpected table ${table}`);
    const query: Record<string, any> = {};
    for (const method of ["select", "in", "or", "order"]) query[method] = () => query;
    query.limit = () => Promise.resolve({ data: [], error: null });
    return query;
  });
});

it("still attempts FCM campaigns when the Store queue RPC is unavailable", async () => {
  state.store.mockRejectedValue(new Error("claim_store_paid_deliveries unavailable"));
  const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    ok: false,
    dispatched: 0,
    reason: "store_paid_dispatch_unavailable",
  });
  expect(state.support).toHaveBeenCalledTimes(1);
  expect(state.from).toHaveBeenCalledWith("push_campaigns");
});

it("continues Store and FCM when support delivery fails", async () => {
  state.support.mockRejectedValue(new Error("support unavailable"));
  const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ reason: "support_dispatch_unavailable" });
  expect(state.store).toHaveBeenCalledTimes(1);
  expect(state.from).toHaveBeenCalledWith("push_campaigns");
});

it("returns healthy only after both transactional lanes and FCM query succeed", async () => {
  const response = await dispatch({ request: new Request("https://ilwirsports.app/api/public/push-dispatch") });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true, dispatched: 0 });
  expect(state.support).toHaveBeenCalledTimes(1);
  expect(state.store).toHaveBeenCalledTimes(1);
  expect(state.from).toHaveBeenCalledWith("push_campaigns");
});
